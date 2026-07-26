// ==UserScript==
// @name         Bilibili智能倍速播放器
// @namespace    https://github.com/zhenachu/bili2026-speed-whitelist
// @version      3.0
// @description  Bilibili 自动 1.25 倍速播放，白名单内的 UP 保持原速
// @author       zhenachu
// @homepageURL  https://github.com/zhenachu/bili2026-speed-whitelist
// @supportURL   https://github.com/zhenachu/bili2026-speed-whitelist/issues
// @downloadURL  https://raw.githubusercontent.com/zhenachu/bili2026-speed-whitelist/main/bilibili-speed-whitelist.user.js
// @updateURL    https://raw.githubusercontent.com/zhenachu/bili2026-speed-whitelist/main/bilibili-speed-whitelist.user.js
// @match        *://www.bilibili.com/video/*
// @match        *://www.bilibili.com/bangumi/play/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // ============ 配置 ============
    const CONFIG = {
        TARGET_SPEED: 1.25,
        MAX_ATTEMPTS: 30,
        RETRY_INTERVAL: 500,
        STORAGE_KEY: 'bilibili_smart_player_config',
        CSS_PREFIX: 'usbp',   // userscript-bilibili-player
    };

    // ============ 状态 ============
    let state = {
        currentVideoId: null,
        currentUpId: null,
        currentUpName: null,
        isVideoSet: false,
        attemptCount: 0,
    };

    // ============ 存储 ============
    // 白名单语义: 名单里的 UP → 保持原速播放
    function getConfig() {
        const defaults = { whitelist: [], enabled: true };
        try {
            const raw = GM_getValue(CONFIG.STORAGE_KEY, defaults);
            const cfg = (raw && typeof raw === 'object') ? raw : {};

            // 兼容 v2 旧数据: 老字段 blacklist → 迁移到 whitelist
            if (!Array.isArray(cfg.whitelist)) {
                if (Array.isArray(cfg.blacklist)) {
                    console.log('[USBP] 检测到 v2 旧配置, 迁移 blacklist → whitelist');
                    cfg.whitelist = cfg.blacklist;
                    delete cfg.blacklist;
                    GM_setValue(CONFIG.STORAGE_KEY, cfg);
                } else {
                    cfg.whitelist = [];
                }
            }
            if (typeof cfg.enabled !== 'boolean') cfg.enabled = true;
            return cfg;
        } catch (e) {
            console.error('[USBP] 读配置失败:', e);
            return { ...defaults };
        }
    }

    function saveConfig(config) {
        try {
            GM_setValue(CONFIG.STORAGE_KEY, config);
            return true;
        } catch (e) {
            console.error('[USBP] 存配置失败:', e);
            return false;
        }
    }

    // ============ UP 主识别 (最关键的修复) ============
    // 直接读 B 站页面自己注入的 __INITIAL_STATE__，绝不用 DOM 猜
    function getCurrentUpInfo() {
        try {
            const s = unsafeWindow.__INITIAL_STATE__;
            if (!s) return null;

            // 普通视频页
            if (s.videoData && s.videoData.owner) {
                return {
                    id: String(s.videoData.owner.mid),
                    name: s.videoData.owner.name,
                };
            }
            // 番剧页 (season)
            if (s.mediaInfo && s.mediaInfo.upInfo) {
                return {
                    id: String(s.mediaInfo.upInfo.mid),
                    name: s.mediaInfo.upInfo.uname,
                };
            }
            // 番剧另一种字段
            if (s.upData) {
                return {
                    id: String(s.upData.mid),
                    name: s.upData.name || s.upData.uname,
                };
            }
        } catch (e) {
            console.error('[USBP] 读 __INITIAL_STATE__ 失败:', e);
        }
        return null;
    }

    // ============ 视频/番剧 ID ============
    function getCurrentVideoId() {
        try {
            const m = location.href.match(/\/(BV[0-9A-Za-z]+|ss\d+|ep\d+)/);
            return m ? m[1] : null;
        } catch (e) {
            return null;
        }
    }

    // ============ 白名单判断 ============
    function isCurrentUpWhitelisted() {
        const config = getConfig();
        const up = getCurrentUpInfo();
        if (!up) return false;
        return config.whitelist.some(item => item.id === up.id);
    }

    // ============ 播放速度控制 ============
    function setPlaybackSpeed(video, forceSpeed) {
        if (!video || typeof video.playbackRate !== 'number') return false;

        const config = getConfig();
        if (!config.enabled) return false;

        const desired = forceSpeed !== undefined
            ? forceSpeed
            : (isCurrentUpWhitelisted() ? 1.0 : CONFIG.TARGET_SPEED);

        if (video.readyState > 0) {
            if (Math.abs(video.playbackRate - desired) > 0.001) {
                video.playbackRate = desired;
                console.log(`[USBP] 播放速度 → ${desired}x`);
            }
            return true;
        }
        return false;
    }

    function applySpeedToAllVideos(forceSpeed) {
        const videos = document.querySelectorAll('video');
        let ok = false;
        videos.forEach(v => {
            if (setPlaybackSpeed(v, forceSpeed)) ok = true;

            if (!v.dataset.usbpBound) {
                v.dataset.usbpBound = '1';

                // 分 P 切换 / 番剧换集：重置状态并重设速度
                v.addEventListener('loadedmetadata', () => {
                    state.isVideoSet = false;
                    state.attemptCount = 0;
                    v.dataset.usbpGuardUntil = String(Date.now() + 6000);
                    trySetSpeed();
                });

                // 播放开始时也补一次 (B站的速度记忆常在 play 前后应用)
                v.addEventListener('play', () => {
                    setPlaybackSpeed(v);
                });

                // 关键: 6秒守卫窗口内, 如果 B 站/其他脚本把速度改掉了, 抢回来
                v.addEventListener('ratechange', () => {
                    const guardUntil = parseInt(v.dataset.usbpGuardUntil || '0', 10);
                    if (Date.now() > guardUntil) return; // 守卫期已过, 尊重用户手动调速

                    const config = getConfig();
                    if (!config.enabled) return;

                    const desired = isCurrentUpWhitelisted() ? 1.0 : CONFIG.TARGET_SPEED;
                    if (Math.abs(v.playbackRate - desired) > 0.001) {
                        console.log(`[USBP] 速度被改为 ${v.playbackRate}, 抢回 ${desired}`);
                        v.playbackRate = desired;
                    }
                });

                // 首次绑定时也开启一个守卫窗口
                v.dataset.usbpGuardUntil = String(Date.now() + 6000);
            }
        });
        return ok;
    }

    // ============ 通知 ============
    function showNotification(message, type = 'success') {
        const cls = `${CONFIG.CSS_PREFIX}-notice`;
        document.querySelectorAll('.' + cls).forEach(n => n.remove());

        const notice = document.createElement('div');
        notice.className = cls;
        notice.textContent = message;
        notice.style.cssText = `
            position: fixed; top: 20px; right: 20px;
            background: ${type === 'success' ? '#00a1d6' : '#ff4d4f'};
            color: white; padding: 12px 20px;
            border-radius: 4px; z-index: 2147483647;
            font-size: 14px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            transition: opacity .3s, transform .3s; max-width: 320px;
        `;
        document.body.appendChild(notice);
        setTimeout(() => {
            notice.style.opacity = '0';
            notice.style.transform = 'translateY(-20px)';
            setTimeout(() => notice.remove(), 300);
        }, 2500);
    }

    // ============ 白名单按钮 (播放器控制栏) ============
    function createWhitelistButton() {
        const controlBar = document.querySelector(
            '.bpx-player-control-bottom-right, .bpx-player-control-bottom, .bilibili-player-control, .bui-player-control-bottom'
        );
        if (!controlBar) return;

        const rightSide = controlBar.classList.contains('bpx-player-control-bottom-right')
            ? controlBar
            : controlBar.querySelector('.bpx-player-control-bottom-right, .bpx-player-control-right, .bilibili-player-control-right');
        if (!rightSide) return;

        // 稳定锚点: 按优先级找目标位置, 只放在这些按钮的左边
        // 顺序 (从左到右): 画质(1080P) → 倍速 → 音量 → 字幕 → 设置 → 画中画 → 网页全屏 → 全屏
        // 我们插在画质左侧, 就永远在最左, 不会漂
        const anchorSelectors = [
            '.bpx-player-ctrl-quality',      // 1080P 画质
            '.bpx-player-ctrl-playbackrate', // 倍速
            '.bpx-player-ctrl-volume',       // 音量
            '.bpx-player-ctrl-subtitle',     // 字幕
            '.bpx-player-ctrl-setting',      // 设置
            '.bpx-player-ctrl-pip',          // 画中画
            '.bpx-player-ctrl-web',          // 网页全屏
            '.bpx-player-ctrl-wide',
            '.bpx-player-ctrl-full',
        ];
        let anchor = null;
        for (const sel of anchorSelectors) {
            anchor = rightSide.querySelector(sel);
            if (anchor) break;
        }
        if (!anchor) return; // 控制栏还没就绪, 等下次调用

        const btnCls = `${CONFIG.CSS_PREFIX}-wl-btn`;
        const up = getCurrentUpInfo();
        if (!up) return;

        const config = getConfig();
        const isWL = config.whitelist.some(i => i.id === up.id);

        // 幂等: 如果按钮已存在且 (1) 位置正确 (2) 状态没变, 什么都不做
        const existing = document.querySelector('.' + btnCls);
        if (existing) {
            const positionOk = existing.nextElementSibling === anchor && existing.parentElement === rightSide;
            const stateOk = existing.dataset.usbpWl === (isWL ? '1' : '0');
            if (positionOk && stateOk) return;
            existing.remove();
        }

        // 完全复用 B 站原生按钮的三层结构 + 类名, CSS 对齐/尺寸/hover 全部继承
        const btn = document.createElement('div');
        btn.className = `bpx-player-ctrl-btn ${btnCls}`;
        btn.dataset.usbpWl = isWL ? '1' : '0';
        btn.setAttribute('role', 'button');
        btn.setAttribute('aria-label', isWL ? `已加入白名单 (${up.name} 原速)` : `加入白名单 (${up.name})`);
        btn.setAttribute('tabindex', '0');
        // 尺寸完全交给 B 站原生 .bpx-player-ctrl-btn 类, 别用 inline 覆盖
        btn.style.cssText = `position: relative;`;

        // 图标: 统一白色描边, 已加白右下角加小绿点
        const iconPath = isWL
            ? `<circle cx="44" cy="44" r="26" fill="none" stroke="currentColor" stroke-width="6"/>
               <path d="M32 44 L40 52 L56 36" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
               <circle cx="66" cy="66" r="8" fill="#7ecb7e"/>`
            : `<circle cx="44" cy="44" r="26" fill="none" stroke="currentColor" stroke-width="6"/>
               <path d="M44 32 L44 56 M32 44 L56 44" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>`;

        // 结构完全对齐原生: .bpx-player-ctrl-btn > .bpx-player-ctrl-btn-icon > .bpx-common-svg-icon > svg
        // SVG width/height 用 24 兜底 (CSS 未加载时最多渲染 24px 小图, 不会闪出巨图)
        btn.innerHTML = `
            <div class="bpx-player-ctrl-btn-icon">
                <span class="bpx-common-svg-icon">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 88 88"
                         width="24" height="24" preserveAspectRatio="xMidYMid meet"
                         style="width:100%;height:100%;color:rgb(255,255,255);">
                        ${iconPath}
                    </svg>
                </span>
            </div>
        `;

        // 自建 tooltip
        const tooltip = document.createElement('div');
        tooltip.textContent = isWL ? '已在白名单 · 保持原速' : '加入白名单 · 原速播放';
        tooltip.style.cssText = `
            position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%);
            margin-bottom: 8px; padding: 4px 10px; border-radius: 4px;
            background: rgba(0,0,0,.85); color: #fff;
            font-size: 12px; line-height: 1.5; white-space: nowrap;
            pointer-events: none; opacity: 0; transition: opacity .15s;
            z-index: 100;
        `;
        btn.appendChild(tooltip);
        btn.addEventListener('mouseenter', () => tooltip.style.opacity = '1');
        btn.addEventListener('mouseleave', () => tooltip.style.opacity = '0');

        // 插到锚点左边
        rightSide.insertBefore(btn, anchor);

        btn.addEventListener('click', () => {
            const upNow = getCurrentUpInfo();
            if (!upNow) return showNotification('无法获取 UP 主信息', 'error');

            const cfg = getConfig();
            const inList = cfg.whitelist.some(i => i.id === upNow.id);

            if (inList) {
                cfg.whitelist = cfg.whitelist.filter(i => i.id !== upNow.id);
                if (saveConfig(cfg)) {
                    showNotification(`已移出白名单: ${upNow.name}`);
                    applySpeedToAllVideos(CONFIG.TARGET_SPEED);
                    setTimeout(createWhitelistButton, 50);
                }
            } else {
                cfg.whitelist.push({ id: upNow.id, name: upNow.name });
                if (saveConfig(cfg)) {
                    showNotification(`已加入白名单: ${upNow.name} (原速)`);
                    applySpeedToAllVideos(1.0);
                    setTimeout(createWhitelistButton, 50);
                }
            }
        });
    }

    // ============ 尝试设置速度 ============
    function trySetSpeed() {
        state.attemptCount++;
        if (state.attemptCount > CONFIG.MAX_ATTEMPTS) return;

        const newVid = getCurrentVideoId();
        const newUp = getCurrentUpInfo();

        if (newVid && newVid !== state.currentVideoId) {
            state.currentVideoId = newVid;
            state.isVideoSet = false;
            state.attemptCount = 0;
        }
        if (newUp && newUp.id !== state.currentUpId) {
            state.currentUpId = newUp.id;
            state.currentUpName = newUp.name;
            state.isVideoSet = false;
            setTimeout(createWhitelistButton, 300);
        }

        if (state.isVideoSet) return;

        if (applySpeedToAllVideos()) {
            state.isVideoSet = true;
        } else {
            setTimeout(trySetSpeed, CONFIG.RETRY_INTERVAL);
        }
    }

    // ============ 油猴菜单：管理白名单 ============
    function registerMenus() {
        GM_registerMenuCommand('📋 查看白名单', () => {
            const cfg = getConfig();
            const text = cfg.whitelist.length
                ? cfg.whitelist.map((u, i) => `${i + 1}. ${u.name} (${u.id})`).join('\n')
                : '(空)';
            alert(`白名单 (${cfg.whitelist.length} 位 UP，原速播放):\n\n${text}`);
        });

        GM_registerMenuCommand('🗑️ 清空白名单', () => {
            if (!confirm('确定要清空白名单吗？')) return;
            const cfg = getConfig();
            cfg.whitelist = [];
            if (saveConfig(cfg)) {
                showNotification('白名单已清空');
                applySpeedToAllVideos(CONFIG.TARGET_SPEED);
                setTimeout(createWhitelistButton, 50);
            }
        });

        GM_registerMenuCommand('🔀 移除某个 UP', () => {
            const cfg = getConfig();
            if (!cfg.whitelist.length) return alert('白名单是空的');
            const list = cfg.whitelist.map((u, i) => `${i + 1}. ${u.name}`).join('\n');
            const idx = prompt(`输入序号移除：\n\n${list}`);
            const n = parseInt(idx, 10);
            if (!n || n < 1 || n > cfg.whitelist.length) return;
            const removed = cfg.whitelist.splice(n - 1, 1)[0];
            if (saveConfig(cfg)) {
                showNotification(`已移除: ${removed.name}`);
                if (removed.id === state.currentUpId) applySpeedToAllVideos(CONFIG.TARGET_SPEED);
                setTimeout(createWhitelistButton, 50);
            }
        });

        GM_registerMenuCommand('⚡ 切换开关 (启用/禁用)', () => {
            const cfg = getConfig();
            cfg.enabled = !cfg.enabled;
            if (saveConfig(cfg)) {
                showNotification(`脚本已${cfg.enabled ? '启用' : '禁用'}`);
                if (cfg.enabled) {
                    state.isVideoSet = false;
                    state.attemptCount = 0;
                    trySetSpeed();
                } else {
                    applySpeedToAllVideos(1.0);
                }
            }
        });

        GM_registerMenuCommand('📤 导出白名单 (复制到剪贴板)', async () => {
            const cfg = getConfig();
            const json = JSON.stringify({
                version: 1,
                exportedAt: new Date().toISOString(),
                whitelist: cfg.whitelist,
            }, null, 2);
            try {
                await navigator.clipboard.writeText(json);
                showNotification(`已复制 ${cfg.whitelist.length} 位 UP 到剪贴板`);
            } catch (e) {
                // clipboard API 权限被拒时的兜底: 弹窗展示让用户手动复制
                prompt('复制以下 JSON 到另一台设备:', json);
            }
        });

        GM_registerMenuCommand('📥 导入白名单 (从剪贴板/输入)', async () => {
            let text = '';
            try {
                text = await navigator.clipboard.readText();
            } catch (e) {
                // 读剪贴板被拒, 弹窗让用户粘贴
            }
            if (!text) {
                text = prompt('粘贴白名单 JSON:') || '';
            }
            if (!text.trim()) return;

            let parsed;
            try {
                parsed = JSON.parse(text);
            } catch (e) {
                return alert('JSON 格式错误: ' + e.message);
            }
            const incoming = Array.isArray(parsed) ? parsed
                : Array.isArray(parsed.whitelist) ? parsed.whitelist
                : null;
            if (!incoming) return alert('识别不出白名单字段');

            // 合并策略: 询问用户是覆盖还是并集
            const cfg = getConfig();
            const merge = confirm(
                `导入 ${incoming.length} 位 UP\n` +
                `当前 ${cfg.whitelist.length} 位\n\n` +
                `[确定] 合并 (取并集, 保留现有)\n` +
                `[取消] 覆盖 (清空后导入)`
            );

            const clean = incoming.filter(u => u && u.id && u.name).map(u => ({
                id: String(u.id), name: String(u.name),
            }));

            if (merge) {
                const map = new Map(cfg.whitelist.map(u => [u.id, u]));
                clean.forEach(u => map.set(u.id, u));
                cfg.whitelist = Array.from(map.values());
            } else {
                cfg.whitelist = clean;
            }

            if (saveConfig(cfg)) {
                showNotification(`导入成功, 现有 ${cfg.whitelist.length} 位`);
                setTimeout(createWhitelistButton, 50);
            }
        });
    }

    // ============ 页面变化监听 ============
    function observePageChanges() {
        // Hook SPA 路由
        const origPush = history.pushState;
        const origReplace = history.replaceState;
        const onNav = () => {
            setTimeout(() => {
                state.currentVideoId = getCurrentVideoId();
                const up = getCurrentUpInfo();
                state.currentUpId = up ? up.id : null;
                state.currentUpName = up ? up.name : null;
                state.isVideoSet = false;
                state.attemptCount = 0;
                trySetSpeed();
                createWhitelistButton();
            }, 800);
        };
        history.pushState = function (...a) { origPush.apply(this, a); onNav(); };
        history.replaceState = function (...a) { origReplace.apply(this, a); onNav(); };
        window.addEventListener('popstate', onNav);

        // 播放器 DOM 变化 (debounced)
        let timer = null;
        const debouncedHandler = () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                createWhitelistButton();
                trySetSpeed();
            }, 400);
        };

        const attachObserver = () => {
            const target = document.querySelector('.bpx-player-container, #bilibiliPlayer');
            if (!target) {
                setTimeout(attachObserver, 1000);
                return;
            }
            new MutationObserver(debouncedHandler).observe(target, {
                childList: true, subtree: true,
            });
        };
        attachObserver();
    }

    // ============ 初始化 ============
    function init() {
        console.log('[USBP] Bilibili 智能倍速 v3.0 启动');
        state.currentVideoId = getCurrentVideoId();
        const up = getCurrentUpInfo();
        if (up) {
            state.currentUpId = up.id;
            state.currentUpName = up.name;
            console.log(`[USBP] 当前 UP: ${up.name} (${up.id})`);
        }

        registerMenus();
        createWhitelistButton();
        trySetSpeed();
        observePageChanges();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
