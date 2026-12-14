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

let action = ARGV[0] ?? 'status';

if (action == 'info') {
	reply({ ok: true, current: current_version() });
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
