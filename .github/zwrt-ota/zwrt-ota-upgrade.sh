#!/bin/sh
# ZWRT firmware OTA upgrader (runs on-device, detached from rpcd)
# Pulls a signed release from sudwort/ZWRT, verifies SHA256, then sysupgrade.
# NEVER auto-flashes: must be started explicitly via rpcd zwrt_ota start.

STATE_FILE=/tmp/zwrt-ota-state.json
LOG_FILE=/tmp/zwrt-ota-upgrade.log
LOCK_DIR=/tmp/zwrt-ota.lock

REPO_OWNER=sudwort
REPO_NAME=ZWRT
TAG_PREFIX=sg350h-iptv
FW_SUFFIX=sg350h-squashfs-sysupgrade.bin
SUMS_NAME=SHA256SUMS.txt
WORKDIR=/tmp/zwrt-ota-dl

API_BASE="https://api.github.com/repos/$REPO_OWNER/$REPO_NAME"
# ghfast.top 已失效(NXDOMAIN)，改用 gh-proxy.com；前置代理对 API 与 release 下载均生效
MIRROR_PREFIX="https://gh-proxy.com/"
DIRECT_PREFIX="https://github.com/$REPO_OWNER/$REPO_NAME/releases/download"

log() {
	echo "[$(date '+%H:%M:%S')] $*" >> "$LOG_FILE"
}

set_state() {
	# $1=state $2=step $3=total $4=percent $5=message
	cat > "$STATE_FILE" <<EOF
{"state":"$1","step":$2,"total":$3,"percent":$4,"message":"$5","log":""}
EOF
}

fail() {
	log "FAIL: $1"
	set_state error 0 6 0 "$1"
	rmdir "$LOCK_DIR" 2>/dev/null
	exit 1
}

# ---- args ----
TAG="$1"
KEEP="$2"          # keep = preserve config (-k), otherwise factory reset (-n)
USE_MIRROR="$3"    # 1 = try gh-proxy mirror first, 0 = direct only

[ -n "$TAG" ] || fail "未指定目标版本 tag"
case "$TAG" in
	"$TAG_PREFIX"-r[0-9]*) ;;
	*) fail "tag 格式不正确: $TAG" ;;
esac

rm -f "$LOG_FILE"
mkdir -p "$LOCK_DIR" 2>/dev/null || fail "已有升级任务在运行"
echo $$ > "$LOCK_DIR/pid"

log "start tag=$TAG keep=$KEEP mirror=$USE_MIRROR"
set_state running 1 6 8 "准备下载目录"
rm -rf "$WORKDIR"; mkdir -p "$WORKDIR" || fail "无法创建下载目录 $WORKDIR"

download() {
	# $1=url $2=dest ; try mirror then direct
	url="$1"; dest="$2"
	dl() {
		if command -v uclient-fetch >/dev/null 2>&1; then
			uclient-fetch -q -T 30 -O "$dest" "$1"
		else
			wget -q -T 30 -O "$dest" "$1"
		fi
	}
	if [ "$USE_MIRROR" = "1" ]; then
		# 通用前置代理：API 查询(api.github.com)与固件下载(github.com/.../download)都套 gh-proxy
		mirror_url="$MIRROR_PREFIX$url"
		log "try mirror: $mirror_url"
		dl "$mirror_url" && [ -s "$dest" ] && return 0
	fi
	log "try direct: $url"
	dl "$url" && [ -s "$dest" ] && return 0
	return 1
}

FW_NAME=""
SUMS_URL=""
FW_URL=""

set_state running 2 6 25 "查询 Release 附件清单"
log "query release assets"
ASSET_JSON="$WORKDIR/assets.json"
if ! download "$API_BASE/releases/tags/$TAG" "$ASSET_JSON"; then
	fail "无法连接 GitHub API（设备可能无外网）。请先接好 lan4 到主路由，或改用电脑端一键升级脚本。"
fi

FW_NAME=$(grep -o "\"name\"[[:space:]]*:[[:space:]]*\"[^\"]*$FW_SUFFIX\"" "$ASSET_JSON" | head -1 | sed 's/.*"\([^"]*\)"/\1/')
[ -n "$FW_NAME" ] || fail "Release $TAG 中未找到 $FW_SUFFIX 附件"

SUMS_URL="$DIRECT_PREFIX/$TAG/$SUMS_NAME"
FW_URL="$DIRECT_PREFIX/$TAG/$FW_NAME"

set_state running 3 6 40 "下载校验清单"
log "download $SUMS_NAME"
download "$SUMS_URL" "$WORKDIR/$SUMS_NAME" || fail "下载 $SUMS_NAME 失败（设备无外网或镜像不可用）"

set_state running 4 6 70 "下载固件 $FW_NAME"
log "download $FW_NAME"
download "$FW_URL" "$WORKDIR/$FW_NAME" || fail "下载固件失败（设备无外网或镜像不可用）"

set_state running 5 6 90 "校验 SHA256"
log "verify sha256"
# 发布包的 SHA256SUMS.txt 同时列出 initramfs.itb 与 sysupgrade.bin 两行，
# 而这里只下载了 sysupgrade.bin，整份清单 -c 会因缺少 .itb 报 FAILED；
# 所以只取出固件自身那一行来校验。
SUMS_LINE=$(awk -v f="$FW_NAME" '$2==f' "$WORKDIR/$SUMS_NAME" | head -1)
if [ -z "$SUMS_LINE" ]; then
	fail "校验清单中未找到 $FW_NAME 的 SHA256"
fi
log "expect: $SUMS_LINE"
( cd "$WORKDIR" && printf '%s\n' "$SUMS_LINE" | sha256sum -c - 2>&1 ) >> "$LOG_FILE" 2>&1
if ! ( cd "$WORKDIR" && printf '%s\n' "$SUMS_LINE" | sha256sum -c - >/dev/null 2>&1 ); then
	fail "SHA256 校验失败，拒绝刷入"
fi
log "sha256 OK"

set_state running 6 6 97 "刷入固件并重启"
if [ "$KEEP" = "1" ]; then
	log "sysupgrade -k (preserve config)"
	set_state running 6 6 98 "刷入固件（保留配置）并重启"
	/sbin/sysupgrade -k "$WORKDIR/$FW_NAME"
	rc=$?
else
	log "sysupgrade -n (factory reset)"
	set_state running 6 6 98 "刷入固件（恢复出厂）并重启"
	/sbin/sysupgrade -n "$WORKDIR/$FW_NAME"
	rc=$?
fi

# sysupgrade 成功时设备会自行重启，脚本通常走不到这里；
# 若返回且 rc=0，多半是重启调度中，先等重启，避免在重启窗口里误写 error 状态。
if [ "$rc" = "0" ]; then
	log "sysupgrade returned 0, waiting for reboot"
	sleep 60
fi

fail "sysupgrade 返回异常，未重启"
