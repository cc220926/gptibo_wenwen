import { useEffect, useRef, useState } from 'react'
import { BookOpen, ChartNoAxesColumn, Check, CodeXml, Copy, PenLine } from 'lucide-react'

const weekdays = ['周一', '周二', '周三', '周四', '周五']
const counts = [18, 24, 21, 25, 32]
const lastWeek = 100
const total = counts.reduce((sum, count) => sum + count, 0)
const peak = Math.max(...counts)

function WeeklyReport() {
  return <>
    <h3>本周处理 {total} 条工单</h3>
    <p>比上周多 {total - lastWeek} 条，环比增长 <strong>{(total - lastWeek) * 100 / lastWeek}%</strong>。{weekdays[counts.indexOf(peak)]}最多，共 {peak} 条。</p>
    <ol className="case-chart" aria-label="每天处理的工单数">
      {counts.map((count, index) => (
        <li key={weekdays[index]} data-peak={count === peak}>
          <span>{weekdays[index]}</span>
          <i aria-hidden="true" style={{ height: (count / peak * 58) + '%' }} />
          <b>{count}</b>
        </li>
      ))}
    </ol>
  </>
}

const examples = [
  {
    label: '周报', icon: ChartNoAxesColumn, task: '把这些工单记录整理成周报',
    input: '上周一共处理了 ' + lastWeek + ' 条工单。本周的记录是' + counts.map((count, i) => weekdays[i] + ' ' + count + ' 条').join('，') +
      '。请算出总量和环比，指出哪天最多，再画一张柱状图。',
    answer: <WeeklyReport />,
  },
  {
    label: '写作', icon: PenLine, task: '帮我写一条微信改期通知',
    input: '原定周三下午 3 点的产品演示，想改到周四上午 10 点，地点还是 A302 会议室。发给客户，语气礼貌，最后请对方确认。',
    answer: <>
      <h3>您好，想和您商量一下演示时间。</h3>
      <p>原定周三下午 3 点的产品演示，能否改到<strong>周四上午 10 点</strong>？地点仍是 A302 会议室。</p>
      <p>临时调整给您添麻烦了。请问这个时间您方便吗？</p>
    </>,
  },
  {
    label: '学习', icon: BookOpen, task: '用两步算式讲清楚百分比',
    input: '一件 100 元的衣服，先涨价 20%，再降价 20%。为什么最后的价格回不到 100 元？请用小学生能听懂的话解释。',
    answer: <>
      <h3>最后是 96 元，比原价少 4 元</h3>
      <p>涨价时，100 元的 20% 是 20 元。<br /><strong>100 + 20 = 120 元</strong></p>
      <p>降价时，要用新价格算。120 元的 20% 是 24 元。<br /><strong>120 − 24 = 96 元</strong></p>
    </>,
  },
  {
    label: '编程', icon: CodeXml, task: '用 Python 给列表去重',
    input: '请用 Python 3.8 写一个函数，按每个数字第一次出现的顺序保留它。用 [3, 1, 3, 2, 1] 演示，附上运行结果。',
    answer: <>
      <h3>去重后保留原来的顺序</h3>
      <p>字典的键不会重复，并且按插入顺序排列。</p>
      <pre><code>{'def unique(xs):\n    return list(dict.fromkeys(xs))\n\nprint(unique([3, 1, 3, 2, 1]))\n'}<strong># [3, 1, 2]</strong></code></pre>
    </>,
  },
]

function Prompt({ task, input }: { task: string; input: string }) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'manual'>('ready')
  const field = useRef<HTMLTextAreaElement>(null)
  const prompt = task + '。\n' + input
  useEffect(() => {
    if (status === 'manual') {
      field.current?.focus({ preventScroll: true })
      field.current?.select()
    }
    if (status !== 'copied') return
    const timer = window.setTimeout(() => setStatus('ready'), 2200)
    return () => window.clearTimeout(timer)
  }, [status])
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }
  return <div className="case-input">
    <span className="case-label">你可以这样问</span>
    <h3>{task}</h3>
    {status === 'manual' ? <>
      <p role="status">未能自动复制，请手动复制下方提示词。</p>
      <textarea ref={field} readOnly aria-label="完整提示词" rows={4} value={prompt} />
    </> : <>
      <p>{input}</p>
      <button type="button" className="case-copy" onClick={copy}>
        {status === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        <span aria-live="polite">{status === 'copied' ? '已复制' : '复制提示词'}</span>
      </button>
    </>}
  </div>
}

export function UseCases() {
  const [active, setActive] = useState(0)
  const example = examples[active]
  return <section className="use-cases" aria-labelledby="case-heading">
    <div className="case-header">
      <div>
        <h2 id="case-heading">看看 ChatGPT 能做什么</h2>
        <p>切换场景看示例，复制提示词，换成你的内容试试。</p>
      </div>
      <div className="case-switch" role="group" aria-label="选择使用场景">
        {examples.map(({ label, icon: Icon }, index) => (
          <button key={label} type="button" aria-pressed={index === active} aria-controls="case-example" onClick={() => setActive(index)}>
            <Icon size={17} strokeWidth={1.8} aria-hidden="true" />{label}
          </button>
        ))}
      </div>
    </div>
    <div id="case-example" className="case-panel">
      <Prompt key={example.label} task={example.task} input={example.input} />
      <div className="case-output">
        <span className="case-label">回答示例</span>
        {example.answer}
      </div>
    </div>
  </section>
}
