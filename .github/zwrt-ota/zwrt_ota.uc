'use strict';
import * as fs from 'fs';

const STATE_FILE = '/tmp/zwrt-ota-state.json';
const LOG_FILE = '/tmp/zwrt-ota-upgrade.log';
const LOCK_PID_FILE = '/tmp/zwrt-ota.lock/pid';
const UPGRADE_BIN = '/usr/libexec/zwrt-ota-upgrade.sh';
const CACHE_FILE = '/tmp/zwrt-ota-releases-cache.json';
const CACHE_TTL = 300;

// 下载镜像回退顺序：gh-proxy → GitHub 直连 → ghfast（原镜像，恢复后仍可用）。
// 任一镜像能取到合法 SHA256SUMS.txt 即视为该 tag 存在。
const MIRRORS = [
	'https://gh-proxy.com/https://github.com/sudwort/ZWRT/releases/download/',
	'https://github.com/sudwort/ZWRT/releases/download/',
	'https://ghfast.top/https://github.com/sudwort/ZWRT/releases/download/'
];

function reply(obj) {
	print(obj, '\n');
	exit(0);
}

function pid_alive(pid) {
	let n = +pid;
	if (n != n || n <= 1)
		return false;
	return !!fs.access('/proc/' + n);
}

function tail_log(max_lines) {
	let raw = fs.readfile(LOG_FILE);
	if (!raw)
		return '';
	let lines = split(trim(raw), '\n');
	if (length(lines) > max_lines)
		lines = slice(lines, length(lines) - max_lines);
	return join('\n', lines);
}

function current_version() {
	// 优先显示编译期注入的构建号（与首页一致），如 sg350h-iptv-r25。
	// 无 build_tag 的变体（如 pure）才回退到上游 DISTRIB_REVISION。
	let bt = trim(fs.readfile('/usr/share/maofan/build_tag') ?? '');
	if (length(bt))
		return bt;
	let raw = fs.readfile('/etc/openwrt_release');
	if (!raw)
		return '';
	let m = match(raw, /DISTRIB_REVISION='([^']*)'/);
	return m ? m[1] : '';
}

// 探测某个 tag 是否存在：依次尝试多个镜像下载该 tag 的 SHA256SUMS.txt，
// 校验内容是 64 位十六进制哈希开头。任一镜像成功即返回 true。
// 不用 GitHub API（未认证限 60 次/小时，代理共享出口 IP 易 403）。
function probe_tag(n) {
	let tag = 'sg350h-iptv-r' + n;
	let out = '/tmp/zwrt-ota-probe.txt';
	let fetcher = fs.access('/usr/bin/uclient-fetch', 'x') ? 'uclient-fetch' : 'wget';
	for (let i = 0; i < length(MIRRORS); i++) {
		let url = MIRRORS[i] + tag + '/SHA256SUMS.txt';
		try { fs.unlink(out); } catch (e) {}
		system(fetcher + ' -q -T 5 -O ' + out + ' ' + url + ' >/dev/null 2>&1');
		let raw = fs.readfile(out);
		try { fs.unlink(out); } catch (e) {}
		if (raw && match(raw, /^[0-9a-f]{64}[ \t]/))
			return true;
	}
	return false;
}

function current_tag_number() {
	let bt = trim(fs.readfile('/usr/share/maofan/build_tag') ?? '');
	let m = match(bt, /sg350h-iptv-r([0-9]+)/);
	return m ? +m[1] : 0;
}

let action = ARGV[0] ?? 'status';

if (action == 'info') {
	reply({ ok: true, current: current_version() });
}

// 一次 API 请求拿到全部 Release tag（经 gh-proxy，约 2s）。
// 逐个探测 SHA256SUMS 在版本+空号变多后会累计超过 rpcd 的 30s 硬超时，
// 导致"检查更新"一直转圈失败；API 只调一次，配合 5 分钟缓存不会触发限流。
function api_releases() {
	let fetcher = fs.access('/usr/bin/uclient-fetch', 'x') ? 'uclient-fetch' : 'wget';
	let urls = [
		'https://gh-proxy.com/https://api.github.com/repos/sudwort/ZWRT/releases?per_page=15',
		'https://api.github.com/repos/sudwort/ZWRT/releases?per_page=15'
	];
	let out = '/tmp/zwrt-ota-api.json';
	for (let i = 0; i < length(urls); i++) {
		try { fs.unlink(out); } catch (e) {}
		system(fetcher + ' -q -T 8 -O ' + out + ' "' + urls[i] + '" >/dev/null 2>&1');
		let raw = fs.readfile(out);
		try { fs.unlink(out); } catch (e) {}
		if (!raw || length(raw) < 20)
			continue;
		let data;
		try { data = json(raw); } catch (e) { continue; }
		if (!data || !data[0] || !data[0].tag_name)
			continue;
		let tags = [];
		for (let j = 0; j < length(data); j++) {
			let t = data[j].tag_name ?? '';
			if (match(t, /^sg350h-iptv-r[0-9]+$/))
				push(tags, { tag: t });
		}
		if (length(tags))
			return tags;
	}
	return null;
}

// 真正走网络探测可用版本。优先一次 API 拉取；失败才逐个探测 SHA256SUMS。
// 允许跳过空号（如被取消的 r23/r24），否则会被第一个空号卡住找不到新版。
function probe_releases() {
	let api = api_releases();
	if (api)
		return api;

	let cur = current_tag_number();
	if (cur < 1) {
		// 无 build_tag（如 pure 变体）：指数探测 + 二分找最大存在的 tag。
		// 上限 512 降到 128：SG350H 的 r 号远到不了 128，少探好几轮。
		let n = 1;
		while (n < 128 && probe_tag(n * 2))
			n *= 2;
		let lo = n, hi = n * 2;
		while (lo < hi) {
			let mid = int((lo + hi + 1) / 2);
			if (probe_tag(mid)) lo = mid; else hi = mid - 1;
		}
		cur = lo;
	}

	// 往后探：命中就更新 latest，遇空号累计 5 次才停，跨过被取消的空号
	let latest = cur;
	let miss = 0;
	for (let n = cur + 1; n <= cur + 30; n++) {
		if (probe_tag(n)) {
			latest = n;
			miss = 0;
		} else {
			miss++;
			if (miss >= 5)
				break;
		}
	}

	// 往前列最多 3 个版本，同样跳过空号
	let tags = [];
	if (latest >= 1)
		push(tags, { tag: 'sg350h-iptv-r' + latest });
	miss = 0;
	for (let n = latest - 1; n >= 1 && length(tags) < 3; n--) {
		if (probe_tag(n)) {
			push(tags, { tag: 'sg350h-iptv-r' + n });
			miss = 0;
		} else {
			miss++;
			if (miss >= 5)
				break;
		}
	}
	return tags;
}

// 带缓存：CACHE_TTL 秒内重复点「检查最新版」直接读缓存，不再打网络。
function cached_releases() {
	let now = time();
	let raw = fs.readfile(CACHE_FILE);
	if (raw) {
		try {
			let c = json(raw);
			if (c && c.ts && (now - c.ts) < CACHE_TTL && c.releases && length(c.releases))
				return c.releases;
		} catch (e) {}
	}
	let tags = probe_releases();
	if (length(tags)) {
		try { fs.writefile(CACHE_FILE, json({ ts: now, releases: tags })); } catch (e) {}
	}
	return tags;
}

if (action == 'releases') {
	let tags = cached_releases();
	if (!length(tags))
		reply({ ok: false, error: '未探测到可用的固件版本' });
	reply({ ok: true, releases: tags });
}

if (action == 'status') {
	let raw = fs.readfile(STATE_FILE);
	let st = null;
	if (raw) {
		try { st = json(raw); } catch (e) {}
	}
	if (type(st) != 'object') {
		reply({ ok: true, state: 'idle', step: 0, total: 6, percent: 0,
			message: '', current: current_version(), log: '' });
	}
	if (st.state == 'running') {
		let lpid = trim(fs.readfile(LOCK_PID_FILE) ?? '') || ('' + (st.pid ?? ''));
		if (!pid_alive(lpid)) {
			st.state = 'error';
			st.message = '升级进程已意外中止，请查看日志';
		}
	}
	st.ok = true;
	st.current = current_version();
	st.log = tail_log(60);
	reply(st);
}

if (action == 'start') {
	let req = {};
	try {
		if (fs.stdin && !fs.stdin.isatty()) {
			let raw = fs.stdin.read(4096);
			if (raw && length(trim(raw)))
				req = json(raw) ?? {};
		}
	} catch (e) {}

	if (!fs.access(UPGRADE_BIN, 'x'))
		reply({ ok: false, error: '未找到升级脚本 ' + UPGRADE_BIN });

	let tag = (type(req.tag) == 'string') ? trim(req.tag) : '';
	if (!match(tag, /^sg350h-iptv-r[0-9]+$/))
		reply({ ok: false, error: '目标 tag 格式不正确' });

	let keep = (req.keep === true) ? '1' : '0';
	let mirror = (req.mirror !== false) ? '1' : '0';

	let existing_pid = trim(fs.readfile(LOCK_PID_FILE) ?? '');
	if (length(existing_pid) && pid_alive(existing_pid))
		reply({ ok: true, started: false, running: true, message: '升级任务正在进行中' });

	let launcher = fs.access('/usr/bin/setsid', 'x') ? '/usr/bin/setsid '
		: (fs.access('/bin/setsid', 'x') ? '/bin/setsid ' : '');
	let cmd = launcher + UPGRADE_BIN + " '" + tag + "' " + keep + ' ' + mirror + ' </dev/null >/dev/null 2>&1 &';
	let rc = system(cmd);
	if (rc != 0)
		reply({ ok: false, error: '启动后台升级进程失败' });

	reply({ ok: true, started: true, tag: tag, keep: keep == '1', mirror: mirror == '1' });
}

reply({ ok: false, error: '未知操作' });
