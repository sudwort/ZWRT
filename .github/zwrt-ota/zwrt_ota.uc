'use strict';
import * as fs from 'fs';

const STATE_FILE = '/tmp/zwrt-ota-state.json';
const LOG_FILE = '/tmp/zwrt-ota-upgrade.log';
const LOCK_PID_FILE = '/tmp/zwrt-ota.lock/pid';
const UPGRADE_BIN = '/usr/libexec/zwrt-ota-upgrade.sh';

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
	let raw = fs.readfile('/etc/openwrt_release');
	if (!raw)
		return '';
	let m = match(raw, /DISTRIB_REVISION='([^']*)'/);
	return m ? m[1] : '';
}

// 探测某个 tag 是否存在：走 ghfast 镜像下载该 tag 的 SHA256SUMS.txt，校验内容是 64 位十六进制哈希开头。
// 不用 GitHub API（未认证限 60 次/小时，代理共享出口 IP 易 403）；也不直连 github.com（uclient-fetch 会卡死超时）。
function probe_tag(n) {
	let tag = 'sg350h-iptv-r' + n;
	let out = '/tmp/zwrt-ota-probe.txt';
	let fetcher = fs.access('/usr/bin/uclient-fetch', 'x') ? 'uclient-fetch' : 'wget';
	let url = 'https://ghfast.top/https://github.com/sudwort/ZWRT/releases/download/' + tag + '/SHA256SUMS.txt';
	try { fs.unlink(out); } catch (e) {}
	system(fetcher + ' -q -T 8 -O ' + out + ' ' + url + ' >/dev/null 2>&1');
	let raw = fs.readfile(out);
	try { fs.unlink(out); } catch (e) {}
	return !!(raw && match(raw, /^[0-9a-f]{64}[ \t]/));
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

if (action == 'releases') {
	let cur = current_tag_number();
	if (cur < 1) {
		// 没有 build_tag 时（如 pure 变体）：指数探测 + 二分找最大存在的 tag
		let n = 1;
		while (n < 512 && probe_tag(n * 2))
			n *= 2;
		let lo = n, hi = n * 2;
		while (lo < hi) {
			let mid = int((lo + hi + 1) / 2);
			if (probe_tag(mid)) lo = mid; else hi = mid - 1;
		}
		cur = lo;
	}
	let latest = cur;
	for (let i = 1; i <= 30; i++) {
		if (probe_tag(latest + 1))
			latest++;
		else
			break;
	}
	let tags = [];
	for (let n = latest; n >= 1 && length(tags) < 3; n--) {
		if (n == latest || probe_tag(n))
			push(tags, { tag: 'sg350h-iptv-r' + n });
		else
			break;
	}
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
