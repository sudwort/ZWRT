'use strict';
'require view';
'require rpc';
'require ui';
'require dom';

var REPO_API = 'https://api.github.com/repos/sudwort/ZWRT/releases';
var TAG_PREFIX = 'sg350h-iptv-r';

var callInfo = rpc.declare({ object: 'zwrt_ota', method: 'info', expect: {} });
var callStatus = rpc.declare({ object: 'zwrt_ota', method: 'status', expect: {} });
var callStart = rpc.declare({ object: 'zwrt_ota', method: 'start', params: ['tag', 'keep', 'mirror'], expect: {} });

function el(tag, cls, text) {
	var n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text != null) n.textContent = text;
	return n;
}

return view.extend({
	title: _('固件在线升级'),

	render: function() {
		var root = el('div', 'cbi-section');
		var desc = el('p', 'cbi-section-descr',
			_('从 sudwort/ZWRT 的固件 Release 在线升级。固件会经过 SHA256 校验后刷入；升级过程需要设备能访问 GitHub（桥接模式下请先把 lan4 接到主路由），否则请改用电脑端一键升级脚本。'));
		root.appendChild(desc);

		// current version
		var curBox = el('div', 'cbi-section-node');
		var curLabel = el('strong', null, _('当前固件：'));
		var curVer = el('span', null, _('读取中…'));
		curBox.appendChild(curLabel);
		curBox.appendChild(curVer);
		root.appendChild(curBox);

		// version select
		var selBox = el('div', 'cbi-section-node');
		selBox.style.marginTop = '12px';
		selBox.appendChild(el('label', null, _('目标版本：')));
		var sel = document.createElement('select');
		sel.style.marginLeft = '8px';
		sel.appendChild(new Option(_('点击「检查最新版」加载'), ''));
		selBox.appendChild(sel);
		var checkBtn = el('button', 'cbi-button cbi-button-action', _('检查最新版'));
		checkBtn.type = 'button';
		checkBtn.style.marginLeft = '8px';
		selBox.appendChild(checkBtn);
		var latestNote = el('span', 'cbi-section-descr', '');
		selBox.appendChild(latestNote);
		root.appendChild(selBox);

		// options
		var optBox = el('div', 'cbi-section-node');
		optBox.style.marginTop = '12px';
		var keepLabel = document.createElement('label');
		var keepChk = document.createElement('input');
		keepChk.type = 'checkbox';
		keepLabel.appendChild(keepChk);
		keepLabel.appendChild(document.createTextNode(' ' + _('保留配置升级（-k），不勾选则恢复出厂（-n）')));
		optBox.appendChild(keepLabel);
		optBox.appendChild(el('br'));
		var mirrorLabel = document.createElement('label');
		var mirrorChk = document.createElement('input');
		mirrorChk.type = 'checkbox';
		mirrorChk.checked = true;
		mirrorLabel.appendChild(mirrorChk);
		mirrorLabel.appendChild(document.createTextNode(' ' + _('优先使用国内镜像 ghfast.top（失败自动切换直连）')));
		optBox.appendChild(mirrorLabel);
		root.appendChild(optBox);

		// start button
		var startBtn = el('button', 'cbi-button cbi-button-positive', _('开始升级'));
		startBtn.type = 'button';
		startBtn.style.marginTop = '14px';
		root.appendChild(startBtn);

		// progress
		var progWrap = el('div', 'cbi-section-node');
		progWrap.style.marginTop = '14px';
		progWrap.style.display = 'none';
		var stage = el('div', null, '');
		var barTrack = el('div', null, '');
		barTrack.style.cssText = 'height:10px;background:#e6e6e6;border-radius:5px;overflow:hidden;margin:6px 0;';
		var barFill = el('div', null, '');
		barFill.style.cssText = 'height:100%;width:0;background:#37c837;transition:width .3s;';
		barTrack.appendChild(barFill);
		var pct = el('span', null, '0%');
		var logBox = el('pre', null, '');
		logBox.style.cssText = 'max-height:220px;overflow:auto;background:#f6f6f6;padding:8px;font-size:12px;';
		progWrap.appendChild(stage);
		progWrap.appendChild(barTrack);
		progWrap.appendChild(pct);
		progWrap.appendChild(logBox);
		root.appendChild(progWrap);

		var pollTimer = null;
		var running = false;

		function renderState(st) {
			if (!st || st.state === 'idle') return;
			progWrap.style.display = '';
			stage.textContent = st.message || '';
			var p = st.percent || 0;
			barFill.style.width = p + '%';
			pct.textContent = p + '%';
			if (st.log) logBox.textContent = st.log;
			if (st.state === 'running') {
				running = true;
				startBtn.disabled = true;
				startBtn.textContent = _('升级中…');
			} else {
				running = false;
				startBtn.disabled = false;
				startBtn.textContent = _('开始升级');
				if (st.state === 'error') {
					barFill.style.background = '#e04545';
					ui.showModal(_('升级失败'), [ el('p', null, st.message || _('未知错误')) ]);
				}
			}
		}

		function poll() {
			callStatus().then(function(st) {
				renderState(st);
				if (st && st.state === 'running')
					pollTimer = setTimeout(poll, 1500);
				else if (st && st.state === 'done')
					setTimeout(function() { location.reload(); }, 3000);
			}).catch(function() {});
		}

		checkBtn.onclick = function() {
			checkBtn.disabled = true;
			checkBtn.textContent = _('检查中…');
			latestNote.textContent = '';
			fetch(REPO_API + '?per_page=10').then(function(r) {
				if (!r.ok) throw new Error('HTTP ' + r.status);
				return r.json();
			}).then(function(list) {
				var tags = (list || []).filter(function(x) {
					return x.tag_name && x.tag_name.indexOf(TAG_PREFIX) === 0;
				}).sort(function(a, b) {
					return (b.published_at || '').localeCompare(a.published_at || '');
				});
				while (sel.firstChild) sel.removeChild(sel.firstChild);
				if (!tags.length) {
					sel.appendChild(new Option(_('未找到固件 Release'), ''));
					return;
				}
				tags.forEach(function(t, i) {
					sel.appendChild(new Option(t.tag_name + '  (' + (t.published_at || '').slice(0, 10) + ')', t.tag_name));
				});
				latestNote.textContent = _('共 ') + tags.length + _(' 个固件版本，最新：') + tags[0].tag_name;
			}).catch(function(e) {
				latestNote.textContent = _('无法从浏览器访问 GitHub（') + (e.message || e) + _('）。可手动填写 tag，或使用电脑端脚本。');
				var mInput = document.createElement('input');
				mInput.type = 'text';
				mInput.placeholder = TAG_PREFIX + '18';
				mInput.style.marginLeft = '8px';
				sel.parentNode.insertBefore(mInput, checkBtn);
				sel._manual = mInput;
			}).finally(function() {
				checkBtn.disabled = false;
				checkBtn.textContent = _('检查最新版');
			});
		};

		startBtn.onclick = function() {
			var tag = (sel._manual && sel._manual.value.trim()) || sel.value;
			if (!tag) {
				ui.showModal(_('请先选择版本'), [ el('p', null, _('请先点「检查最新版」选择目标版本，或手动填写 tag。')) ]);
				return;
			}
			var keep = keepChk.checked;
			var msg = _('确认刷入 ') + tag + _(' ？\n\n') +
				(keep ? _('保留配置（-k）') : _('恢复出厂（-n，将清除现有配置）')) +
				_('\n\n刷机过程中请勿断电。刷入后设备会自动重启。');
			if (!window.confirm(msg)) return;
			barFill.style.background = '#37c837';
			progWrap.style.display = '';
			startBtn.disabled = true;
			startBtn.textContent = _('启动中…');
			callStart(tag, keep, mirrorChk.checked).then(function(res) {
				if (!res || res.ok === false) {
					var em = (res && res.error) || _('启动失败');
					ui.showModal(_('启动失败'), [ el('p', null, em) ]);
					startBtn.disabled = false;
					startBtn.textContent = _('开始升级');
					return;
				}
				pollTimer = setTimeout(poll, 800);
			}).catch(function(e) {
				ui.showModal(_('启动失败'), [ el('p', null, String(e)) ]);
				startBtn.disabled = false;
				startBtn.textContent = _('开始升级');
			});
		};

		callInfo().then(function(info) {
			curVer.textContent = (info && info.current) || _('未知');
		}).catch(function() {
			curVer.textContent = _('读取失败');
		});
		callStatus().then(function(st) {
			if (st && st.state === 'running') { renderState(st); poll(); }
		}).catch(function() {});

		return root;
	}
});
