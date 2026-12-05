// 单测：不依赖宿主，直接验 wrapDecide 的三种结局
// 用法（在插件目录里）：node test.mjs
import { wrapDecide } from './src/index.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0;
let fail = 0;
const check = (name, got, want) => {
  const ok = got === want;
  console.log(`${ok ? '✓' : '✗'} ${name}  得到 ${got} 期望 ${want}`);
  ok ? pass++ : fail++;
};

// ① 没人答 ⇒ 到点 rejected
{
  const never = () => new Promise(() => {});
  const d = wrapDecide(never, 120);
  check('没人答 ⇒ rejected', await d({ toolName: 'demo' }, {}), 'rejected');
}

// ② 人答了（allowed-once）⇒ 照原样返回，不等超时
{
  const allow = async () => 'allowed-once';
  const d = wrapDecide(allow, 5000);
  check('有人答 ⇒ allowed-once', await d({}, {}), 'allowed-once');
}

// ③ 原 decide 抛错 ⇒ unavailable（fail closed），不抛给上层
{
  const boom = async () => {
    throw new Error('boom');
  };
  const d = wrapDecide(boom, 5000);
  check('原函数抛错 ⇒ unavailable', await d({}, {}), 'unavailable');
}

// ④ 慢答（晚于超时）⇒ 先拒；后到的答案被丢弃，不会二次结算
{
  let late = null;
  const slow = () => new Promise((r) => { late = r; });
  const d = wrapDecide(slow, 100, () => {});
  const got = await d({}, {});
  late?.('allowed-once');
  await sleep(60);
  check('慢答 ⇒ rejected', got, 'rejected');
}

// ⑤ timeoutMs<=0 ⇒ 不设计时器（退回一直等），这里用「人答了」验证通路没被破坏
{
  const allow = async () => 'allowed-once';
  const d = wrapDecide(allow, 0);
  check('超时关闭 ⇒ 正常返回', await d({}, {}), 'allowed-once');
}

console.log(`\n通过 ${pass}，失败 ${fail}`);
process.exit(fail === 0 ? 0 : 1);
