/**
 * dsh-approval-timeout —— 审批没人答就自动拒。
 *
 * 来历：一次提权请求没人应答，从上午挂到中午。需求：半小时无回应直接拒绝。
 * 不改基础包、也不包 request()：
 *   · 基础包 lib/index.js 是启动加载 + ESM 缓存，改完必须重启，npm 升级还会覆盖。
 *   · 包 `request()` 的话，提前返回会造成「一次 asked、两次 decided」——审计对不上。
 *     `request()` 的结构是：append('approval/asked') → await decide() → append('approval/decided')，
 *     所以把超时包在 **decide()** 上，只会产生一条 decided，日志还是成对的。
 *
 * 行为：
 *   · 时长：config.timeoutMs → 环境变量 DSH_APPROVAL_TIMEOUT_MS → 默认 30 分钟；<=0 关闭
 *   · 到点结算 'rejected'（fail-closed，绝不放行）
 *   · 不点任何 UI 按钮：界面上的提问框留着，人回来自己关
 *   · 原 decide() 还会继续挂着等回答，但它的结果被丢弃
 */

import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';

export const name = 'dsh-approval-timeout';

/** approval 服务是必需要的；没有它这插件什么也做不了 */
export const inject = ['approval'];

const LOG = joinPath(tmpdir(), 'dsh-approval-timeout.log');
const DEFAULT_MS = 30 * 60 * 1000;

function log(line) {
  try {
    // 同步写，量小；失败也不许影响审批链路
    appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`, 'utf8');
  } catch {
    /* 记不上就算了 */
  }
}

function resolveTimeoutMs(config) {
  const fromConfig = Number(config?.timeoutMs);
  if (Number.isFinite(fromConfig) && fromConfig !== 0) return fromConfig;
  const fromEnv = Number(process.env.DSH_APPROVAL_TIMEOUT_MS);
  if (Number.isFinite(fromEnv) && fromEnv !== 0) return fromEnv;
  return DEFAULT_MS;
}

/**
 * 把 decide 包成「谁先到算谁」。
 * 单独抽出来是为了能脱离宿主单测（见同目录 test.mjs）。
 */
export function wrapDecide(original, timeoutMs, onTimeout = () => {}) {
  return (req, session) =>
    new Promise((resolve) => {
      let done = false;
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              if (done) return;
              done = true;
              try { onTimeout(req); } catch { /* 日志失败不影响结算 */ }
              resolve('rejected');
            }, timeoutMs)
          : null;
      const settle = (outcome) => {
        if (done) return;
        done = true;
        if (timer !== null) clearTimeout(timer);
        resolve(outcome);
      };
      Promise.resolve()
        .then(() => original(req, session))
        .then(settle, () => settle('unavailable'));
    });
}

export async function apply(ctx, config = {}) {
  const timeoutMs = resolveTimeoutMs(config);
  if (!(timeoutMs > 0)) return;

  const svc = typeof ctx.get === 'function' ? ctx.get('approval') : ctx.approval;
  if (!svc || typeof svc.decide !== 'function') {
    log('拿不到 approval.decide，插件不生效');
    return;
  }

  const original = svc.decide.bind(svc);
  svc.decide = wrapDecide(original, timeoutMs, (req) => {
    log(`超时 ${timeoutMs} ms ⇒ rejected ｜工具: ${req?.toolName ?? '?'} ｜理由: ${req?.reason ?? '-'}`);
  });
  log(`插件装载，超时 ${timeoutMs} ms`);

  // 卸载时还回去，别把宿主的服务改出持久副作用
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      svc.decide = original;
      log('插件卸载，decide 已还原');
    });
  }
}
