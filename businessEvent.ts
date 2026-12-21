// 由 static-analytics.cjs 和公共模板生成。修改事件逻辑时请同步两个站点。
// 仅保留站点标识和固定事件名，不传页面地址、来源、用户或业务数据。
export function trackCompletion() {
  try {
    if (typeof window === 'undefined' || window.location.hostname !== 'trpgtool.monocanto.com') return;
    type Tracker = { track: (payload: (context: { website: string }) => object) => unknown };
    const tracker = (window as Window & { umami?: Tracker }).umami;
    if (!tracker) return;
    const result = tracker.track(({ website }) => ({
      website, hostname: 'trpgtool.monocanto.com', url: '/', name: 'room_created',
    }));
    void Promise.resolve(result).catch(() => undefined);
  } catch {
    // 统计脚本被拦截时，继续正常业务流程。
  }
}
