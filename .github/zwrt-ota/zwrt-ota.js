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

var STYLE_ID = 'zwrt-ota-style';
var OTA_CSS = [
	'.zwrt-ota{max-width:820px;margin:0 auto;display:flex;flex-direction:column;gap:16px}',
	'.zwrt-ota .zo-card{background:var(--mf-card-bg,var(--card-bg,#fff));border:1px solid var(--mf-border,var(--border-color,#e5e7eb));border-radius:14px;padding:20px 22px;box-shadow:0 1px 3px rgba(0,0,0,.04)}',
	'.zwrt-ota .zo-head{display:flex;align-items:center;gap:12px;margin-bottom:6px}',
	'.zwrt-ota .zo-head .zo-ico{width:38px;height:38px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:11px;background:linear-gradient(135deg,#22c55e,#0ea5e9);color:#fff}',
	'.zwrt-ota .zo-head .zo-ico svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
	'.zwrt-ota .zo-head h2{margin:0;font-size:17px;font-weight:700;color:var(--mf-ink,var(--text-color,#1f2937))}',
	'.zwrt-ota .zo-head .zo-tag{margin-left:auto;font-size:11px;font-weight:600;padding:4px 10px;border-radius:999px;background:rgba(34,197,94,.12);color:#16a34a;white-space:nowrap}',
	'.zwrt-ota .zo-desc{margin:0 0 2px;font-size:13px;line-height:1.7;color:var(--mf-muted,var(--text-color,#6b7280))}',
	'.zwrt-ota .zo-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:14px}',
	'.zwrt-ota .zo-label{font-size:13px;font-weight:600;color:var(--mf-ink,var(--text-color,#374151));min-width:74px}',
	'.zwrt-ota .zo-cur{display:inline-flex;align-items:center;gap:7px;font-size:14px;font-weight:700;color:var(--mf-ink,var(--text-color,#111827));font-variant-numeric:tabular-nums}',
	'.zwrt-ota .zo-cur .zo-dot{width:8px;height:8px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 3px rgba(34,197,94,.15)}',
	'.zwrt-ota select.zo-sel{flex:1;min-width:240px;padding:9px 12px;font-size:13px;border:1px solid var(--mf-border,var(--border-color,#d1d5db));border-radius:9px;background:var(--mf-card-bg,var(--card-bg,#fff));color:var(--mf-ink,var(--text-color,#374151));outline:none}',
	'.zwrt-ota select.zo-sel:focus{border-color:#0ea5e9;box-shadow:0 0 0 3px rgba(14,165,233,.15)}',
	'.zwrt-ota button.zo-btn{display:inline-flex;align-items:center;gap:6px;padding:9px 16px;font-size:13px;font-weight:600;border-radius:9px;border:1px solid var(--mf-border,var(--border-color,#d1d5db));background:var(--mf-card-bg,var(--card-bg,#fff));color:var(--mf-ink,var(--text-color,#374151));cursor:pointer;transition:.15s;white-space:nowrap}',
	'.zwrt-ota button.zo-btn:hover:not(:disabled){border-color:#0ea5e9;color:#0ea5e9}',
	'.zwrt-ota button.zo-btn:disabled{opacity:.55;cursor:not-allowed}',
	'.zwrt-ota button.zo-btn-primary{border-color:transparent;background:linear-gradient(135deg,#22c55e,#0ea5e9);color:#fff;box-shadow:0 2px 6px rgba(14,165,233,.25)}',
	'.zwrt-ota button.zo-btn-primary:hover:not(:disabled){filter:brightness(1.06);color:#fff}',
	'.zwrt-ota button.zo-btn-start{width:100%;justify-content:center;margin-top:18px;padding:13px;font-size:14px}',
	'.zwrt-ota .zo-note{margin:10px 0 0;font-size:12px;line-height:1.6;color:var(--mf-muted,var(--text-color,#6b7280))}',
	'.zwrt-ota .zo-opt{display:flex;flex-direction:column;gap:14px;margin-top:2px}',
	'.zwrt-ota .zo-opt label{display:flex;align-items:flex-start;gap:10px;font-size:13px;color:var(--mf-ink,var(--text-color,#374151));cursor:pointer}',
	'.zwrt-ota .zo-opt input[type=checkbox]{margin:2px 0 0;width:16px;height:16px;flex:none;accent-color:#0ea5e9;cursor:pointer}',
	'.zwrt-ota .zo-opt .zo-opt-t{font-weight:600}',
	'.zwrt-ota .zo-opt .zo-opt-d{font-size:11.5px;color:var(--mf-muted,var(--text-color,#9ca3af));margin-top:2px}',
	'.zwrt-ota .zo-prog{margin-top:0}',
	'.zwrt-ota .zo-stage{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:var(--mf-ink,var(--text-color,#374151));margin-bottom:10px}',
	'.zwrt-ota .zo-stage .zo-spin{width:14px;height:14px;border:2px solid rgba(14,165,233,.25);border-top-color:#0ea5e9;border-radius:50%;animation:zo-spin .8s linear infinite;flex:none}',
	'.zwrt-ota .zo-track{height:11px;border-radius:999px;background:var(--mf-muted-bg,var(--section-bg,#eef2f7));overflow:hidden;box-shadow:inset 0 1px 2px rgba(0,0,0,.06)}',
	'.zwrt-ota .zo-fill{height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,#22c55e,#84cc16 40%,#0ea5e9);transition:width .35s ease;box-shadow:0 0 8px rgba(34,197,94,.35)}',
	'.zwrt-ota .zo-fill.is-err{background:linear-gradient(90deg,#ef4444,#f97316)}',
	'.zwrt-ota .zo-pct{display:block;text-align:right;font-size:12px;font-weight:700;color:#0ea5e9;margin-top:6px;font-variant-numeric:tabular-nums}',
	'.zwrt-ota .zo-log{margin:12px 0 0;max-height:230px;overflow:auto;background:#0f172a;color:#a7f3d0;padding:12px 14px;border-radius:10px;font:12px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;word-break:break-word}',
	'@keyframes zo-spin{to{transform:rotate(360deg)}}',
	'@media(max-width:560px){.zwrt-ota .zo-row{flex-direction:column;align-items:stretch}.zwrt-ota .zo-label{min-width:0}.zwrt-ota select.zo-sel{min-width:0;width:100%}}'
].join('\n');

function ensureStyle() {
	if (document.getElementById(STYLE_ID))
		return;
	var s = document.createElement('style');
	s.id = STYLE_ID;
	s.textContent = OTA_CSS;
	document.head.appendChild(s);
}

function el(tag, cls, text) {
	var n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text != null) n.textContent = text;
	return n;
}

// LuCI 的 showModal 不会自带关闭按钮，这里统一补一个「关闭」，避免弹窗关不掉只能刷新页面
function msgModal(title, text) {
	var p = el('p', null, text);
	var btn = el('button', 'btn cbi-button', _('关闭'));
	btn.type = 'button';
	btn.onclick = function() { ui.hideModal(); };
	var row = el('div', 'zo-modal-foot');
	row.style.cssText = 'display:flex;justify-content:flex-end;margin-top:16px';
	row.appendChild(btn);
	ui.showModal(title, [ p, row ]);
}

return view.extend({
	title: _('固件在线升级'),

	render: function() {
		ensureStyle();
		var root = el('div', 'zwrt-ota');

		// hero card
		var hero = el('div', 'zo-card');
		var head = el('div', 'zo-head');
		var ico = el('span', 'zo-ico');
		ico.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v7M6.8 6.2a8 8 0 1 0 10.4 0"/></svg>';
		head.appendChild(ico);
		head.appendChild(el('h2', '', _('固件在线升级')));
		head.appendChild(el('span', 'zo-tag', 'SG350H · iptv'));
		hero.appendChild(head);
		hero.appendChild(el('p', 'zo-desc',
			_('从 sudwort/ZWRT 的 Release 在线升级。固件经 SHA256 校验后刷入；升级需设备能访问 GitHub（桥接模式请先把 lan4 接到主路由），否则请用电脑端一键升级脚本。')));
		var curRow = el('div', 'zo-row');
		curRow.appendChild(el('span', 'zo-label', _('当前固件')));
		var curVer = el('span', 'zo-cur');
		curVer.appendChild(el('span', 'zo-dot'));
		var curVerText = el('span', '', _('读取中…'));
		curVer.appendChild(curVerText);
		curRow.appendChild(curVer);
		hero.appendChild(curRow);
		root.appendChild(hero);

		// version card
		var verCard = el('div', 'zo-card');
		verCard.appendChild(el('div', 'zo-head', _('目标版本')));
		var selRow = el('div', 'zo-row');
		var sel = document.createElement('select');
		sel.className = 'zo-sel';
		sel.appendChild(new Option(_('点击「检查最新版」加载'), ''));
		selRow.appendChild(sel);
		var checkBtn = el('button', 'zo-btn', _('检查最新版'));
		checkBtn.type = 'button';
		selRow.appendChild(checkBtn);
		verCard.appendChild(selRow);
		var latestNote = el('p', 'zo-note', '');
		verCard.appendChild(latestNote);
		root.appendChild(verCard);

		// options card
		var optCard = el('div', 'zo-card');
		optCard.appendChild(el('div', 'zo-head', _('升级选项')));
		var optWrap = el('div', 'zo-opt');
		var keepLabel = el('label');
		var keepChk = document.createElement('input');
		keepChk.type = 'checkbox';
		keepLabel.appendChild(keepChk);
		var keepText = el('span');
		keepText.appendChild(el('span', 'zo-opt-t', _('保留配置升级（-k）')));
		keepText.appendChild(el('span', 'zo-opt-d', _('勾选保留现有配置；不勾选则恢复出厂（-n）')));
		keepLabel.appendChild(keepText);
		optWrap.appendChild(keepLabel);
		var mirrorLabel = el('label');
		var mirrorChk = document.createElement('input');
		mirrorChk.type = 'checkbox';
		mirrorChk.checked = true;
		mirrorLabel.appendChild(mirrorChk);
		var mirrorText = el('span');
		mirrorText.appendChild(el('span', 'zo-opt-t', _('优先使用国内镜像 ghfast.top')));
		mirrorText.appendChild(el('span', 'zo-opt-d', _('失败自动切换 GitHub 直连，提高下载成功率')));
		mirrorLabel.appendChild(mirrorText);
		optWrap.appendChild(mirrorLabel);
		optCard.appendChild(optWrap);
		var startBtn = el('button', 'zo-btn zo-btn-primary zo-btn-start', _('开始升级'));
		startBtn.type = 'button';
		optCard.appendChild(startBtn);
		root.appendChild(optCard);

		// progress card (hidden until running)
		var progWrap = el('div', 'zo-card');
		progWrap.style.display = 'none';
		var stage = el('div', 'zo-stage');
		var barTrack = el('div', 'zo-track');
		var barFill = el('div', 'zo-fill');
		barTrack.appendChild(barFill);
		var pct = el('span', 'zo-pct', '0%');
		var logBox = el('pre', 'zo-log', '');
		progWrap.appendChild(stage);
		progWrap.appendChild(barTrack);
		progWrap.appendChild(pct);
		progWrap.appendChild(logBox);
		root.appendChild(progWrap);

		var pollTimer = null;
		var polling = false;
		var rebootWait = false;

		function setStage(text, busy) {
			stage.replaceChildren();
			if (busy)
				stage.appendChild(el('span', 'zo-spin'));
			stage.appendChild(el('span', '', text || ''));
		}

		function renderState(st) {
			if (!st || st.state === 'idle') return;
			progWrap.style.display = '';
			setStage(st.message || '', st.state === 'running');
			var p = st.percent || 0;
			barFill.style.width = p + '%';
			pct.textContent = p + '%';
			if (st.log) logBox.textContent = st.log;
			if (st.state === 'running') {
				startBtn.disabled = true;
				startBtn.textContent = _('升级中…');
			} else {
				startBtn.disabled = false;
				startBtn.textContent = _('开始升级');
				if (st.state === 'error') {
					barFill.className = 'zo-fill is-err';
					msgModal(_('升级失败'), st.message || _('未知错误'));
				}
			}
		}

		function showDone(st) {
			polling = false;
			rebootWait = false;
			barFill.className = 'zo-fill';
			barFill.style.width = '100%';
			pct.textContent = '100%';
			setStage(_('升级完成，设备已重启'), false);
			startBtn.disabled = false;
			startBtn.textContent = _('开始升级');
			if (st && st.current) curVerText.textContent = st.current;
			msgModal(_('升级完成'), _('固件已刷入并重启，当前版本：') + ((st && st.current) || _('未知')) + _('。'));
		}

		function poll() {
			callStatus().then(function(st) {
				if (st && st.state === 'running') {
					if (st.step >= 6 || (st.percent || 0) >= 97) rebootWait = true;
					renderState(st);
					pollTimer = setTimeout(poll, 1500);
					return;
				}
				if (rebootWait && (!st || st.state === 'idle' || st.state === 'done')) {
					// 刷写后设备重启，/tmp 状态文件被清空 → status 返回 idle，这里视为升级完成
					showDone(st);
					return;
				}
				renderState(st);
				if (st && st.state === 'done')
					showDone(st);
			}).catch(function() {
				// 刷写重启期间 rpcd 会短暂不可达：不能停止轮询，提示重启中并继续重试
				if (polling || rebootWait) {
					rebootWait = true;
					setStage(_('设备正在重启，等待重新连接…'), true);
					pollTimer = setTimeout(poll, 3000);
				}
			});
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
				tags.forEach(function(t) {
					sel.appendChild(new Option(t.tag_name + '  (' + (t.published_at || '').slice(0, 10) + ')', t.tag_name));
				});
				latestNote.textContent = _('共 ') + tags.length + _(' 个固件版本，最新：') + tags[0].tag_name;
			}).catch(function(e) {
				latestNote.textContent = _('无法从浏览器访问 GitHub（') + (e.message || e) + _('）。可手动填写 tag，或使用电脑端脚本。');
				var mInput = document.createElement('input');
				mInput.className = 'zo-sel';
				mInput.type = 'text';
				mInput.placeholder = TAG_PREFIX + '18';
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
				msgModal(_('请先选择版本'), _('请先点「检查最新版」选择目标版本，或手动填写 tag。'));
				return;
			}
			var keep = keepChk.checked;
			var msg = _('确认刷入 ') + tag + _(' ？\n\n') +
				(keep ? _('保留配置（-k）') : _('恢复出厂（-n，将清除现有配置）')) +
				_('\n\n刷机过程中请勿断电。刷入后设备会自动重启。');
			if (!window.confirm(msg)) return;
			barFill.className = 'zo-fill';
			progWrap.style.display = '';
			setStage(_('正在启动升级…'), true);
			startBtn.disabled = true;
			startBtn.textContent = _('启动中…');
			callStart(tag, keep, mirrorChk.checked).then(function(res) {
				if (!res || res.ok === false) {
					var em = (res && res.error) || _('启动失败');
					msgModal(_('启动失败'), em);
					startBtn.disabled = false;
					startBtn.textContent = _('开始升级');
					return;
				}
				polling = true;
				pollTimer = setTimeout(poll, 800);
			}).catch(function(e) {
				msgModal(_('启动失败'), String(e));
				startBtn.disabled = false;
				startBtn.textContent = _('开始升级');
			});
		};

		callInfo().then(function(info) {
			curVerText.textContent = (info && info.current) || _('未知');
		}).catch(function() {
			curVerText.textContent = _('读取失败');
		});
		callStatus().then(function(st) {
			if (st && st.state === 'running') { polling = true; renderState(st); poll(); }
		}).catch(function() {});

		return root;
	}
});
