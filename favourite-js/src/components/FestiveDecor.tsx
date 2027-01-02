import { useCallback, useEffect, useRef, useState } from 'react'

// 2027 羊年贺新春装饰层：悬挂灯笼、祥云铜钱纹样、羊角剪纸角落与少量金粉。
// 仅装饰、不拦截点击。
// itemsPage：收藏项页（全屏覆盖层），灯笼保持在左右边缘并下移到工具栏下方；
// 其他页面（首页等）灯笼向内靠，位于标题与搜索框之间。
// 点击页面任意位置会触发持续 2.5 秒的元宝 / 红包 / 铜钱雨。

type DropKind = 'ingot' | 'packet' | 'coin'

interface DropItem {
  id: number
  kind: DropKind
  left: number
  size: number
  duration: number
  delay: number
  drift: number
  rotate: number
}

const RAIN_MS = 2500

function DropSvg({ kind }: { kind: DropKind }) {
  if (kind === 'ingot') {
    // 金元宝
    return (
      <svg viewBox="0 0 48 36" width="100%" height="100%">
        <ellipse cx="24" cy="18" rx="21" ry="12" fill="#F7C948" stroke="#B8860B" strokeWidth="2" />
        <ellipse cx="24" cy="15" rx="13" ry="7.5" fill="#FFE08A" stroke="#B8860B" strokeWidth="1.6" />
        <path d="M6 18c4 7 12 11 18 11s14-4 18-11" fill="none" stroke="#B8860B" strokeWidth="2" strokeLinecap="round" />
        <circle cx="24" cy="14" r="4" fill="#FFF3C4" stroke="#D4A017" strokeWidth="1.4" />
        <text x="24" y="17.5" textAnchor="middle" fontSize="7" fontWeight="700" fill="#A86F00" fontFamily="serif">宝</text>
      </svg>
    )
  }
  if (kind === 'packet') {
    // 红包
    return (
      <svg viewBox="0 0 40 54" width="100%" height="100%">
        <rect x="3" y="3" width="34" height="48" rx="5" fill="#D91E2A" stroke="#F7D774" strokeWidth="2" />
        <path d="M3 8c6 9 12 13 17 13s11-4 17-13" fill="#B3121F" stroke="#F7D774" strokeWidth="1.8" />
        <circle cx="20" cy="25" r="9" fill="#F7D774" stroke="#B3121F" strokeWidth="1.4" />
        <text x="20" y="29.5" textAnchor="middle" fontSize="12" fontWeight="700" fill="#B3121F" fontFamily="serif">福</text>
        <rect x="8" y="43" width="24" height="2.4" rx="1.2" fill="#F7D774" opacity="0.75" />
      </svg>
    )
  }
  // 方孔铜钱
  return (
    <svg viewBox="0 0 44 44" width="100%" height="100%">
      <circle cx="22" cy="22" r="19" fill="#F7C948" stroke="#B8860B" strokeWidth="2" />
      <circle cx="22" cy="22" r="15.5" fill="none" stroke="#D4A017" strokeWidth="1.4" />
      <rect x="15.5" y="15.5" width="13" height="13" fill="#A3121C" stroke="#B8860B" strokeWidth="1.8" />
      <text x="22" y="11" textAnchor="middle" fontSize="5.5" fontWeight="700" fill="#8A5A00" fontFamily="serif">招</text>
      <text x="22" y="38" textAnchor="middle" fontSize="5.5" fontWeight="700" fill="#8A5A00" fontFamily="serif">财</text>
    </svg>
  )
}

export default function FestiveDecor({ itemsPage = false }: { itemsPage?: boolean }) {
  const [drops, setDrops] = useState<DropItem[]>([])
  const idRef = useRef(0)
  const runningRef = useRef(false)
  const timersRef = useRef<number[]>([])

  const triggerRain = useCallback(() => {
    if (runningRef.current) return
    runningRef.current = true

    const kinds: DropKind[] = ['ingot', 'packet', 'coin']
    const spawn = window.setInterval(() => {
      const kind = kinds[Math.floor(Math.random() * kinds.length)]
      const id = ++idRef.current
      const item: DropItem = {
        id,
        kind,
        left: Math.random() * 96,
        size: 30 + Math.random() * 22,
        duration: 1500 + Math.random() * 1000,
        delay: Math.random() * 450,
        drift: (Math.random() - 0.5) * 220,
        rotate: (Math.random() - 0.5) * 720,
      }
      setDrops(prev => [...prev.slice(-70), item])
      const cleanup = window.setTimeout(() => {
        setDrops(prev => prev.filter(d => d.id !== id))
      }, item.duration + item.delay + 200)
      timersRef.current.push(cleanup)
    }, 65)

    const stop = window.setTimeout(() => {
      window.clearInterval(spawn)
      runningRef.current = false
    }, RAIN_MS)
    timersRef.current.push(stop)
  }, [])

  useEffect(() => {
    return () => {
      timersRef.current.forEach(t => {
        window.clearTimeout(t)
        window.clearInterval(t)
      })
      timersRef.current = []
    }
  }, [])

  return (
    <div className={`festive-decor${itemsPage ? ' festive-decor-items' : ''}`} aria-hidden>
      {/* 点击后落下的元宝 / 红包 / 铜钱 */}
      <div className="festive-rain">
        {drops.map(d => (
          <span
            key={d.id}
            className="festive-drop"
            style={{
              left: `${d.left}%`,
              width: d.size,
              height: d.kind === 'packet' ? d.size * 1.35 : d.size,
              animationDuration: `${d.duration}ms`,
              animationDelay: `${d.delay}ms`,
              ['--drift' as string]: `${d.drift}px`,
              ['--rot' as string]: `${d.rotate}deg`,
            }}
          >
            <DropSvg kind={d.kind} />
          </span>
        ))}
      </div>

      {/* 左侧悬挂的横椭圆灯笼（点击灯笼触发彩蛋） */}
      <svg className="festive-lantern festive-lantern-left" viewBox="0 0 100 190" width="84" height="160" onClick={triggerRain}>
        <line x1="50" y1="0" x2="50" y2="22" stroke="#F7D774" strokeWidth="2" />
        <rect x="24" y="20" width="52" height="8" rx="3" fill="#F7D774" />
        {/* 横向椭圆灯身：宽大于高 */}
        <ellipse cx="50" cy="58" rx="46" ry="30" fill="#D91E2A" stroke="#F7D774" strokeWidth="2.5" />
        <ellipse cx="50" cy="58" rx="30" ry="30" fill="none" stroke="#F7D774" strokeOpacity="0.55" strokeWidth="1.5" />
        <ellipse cx="50" cy="58" rx="12" ry="30" fill="none" stroke="#F7D774" strokeOpacity="0.4" strokeWidth="1" />
        <text x="50" y="67" textAnchor="middle" fontSize="24" fontWeight="700" fill="#F7D774" fontFamily="serif">羊</text>
        <rect x="24" y="86" width="52" height="8" rx="3" fill="#F7D774" />
        <line x1="42" y1="94" x2="38" y2="132" stroke="#F7D774" strokeWidth="1.8" />
        <line x1="50" y1="94" x2="50" y2="144" stroke="#D91E2A" strokeWidth="2" />
        <line x1="58" y1="94" x2="62" y2="132" stroke="#F7D774" strokeWidth="1.8" />
        <circle cx="50" cy="150" r="4" fill="#F7D774" />
      </svg>

      <svg className="festive-lantern festive-lantern-right" viewBox="0 0 100 190" width="72" height="137" onClick={triggerRain}>
        <line x1="50" y1="0" x2="50" y2="22" stroke="#F7D774" strokeWidth="2" />
        <rect x="24" y="20" width="52" height="8" rx="3" fill="#F7D774" />
        <ellipse cx="50" cy="58" rx="46" ry="30" fill="#E23B2E" stroke="#F7D774" strokeWidth="2.5" />
        <ellipse cx="50" cy="58" rx="30" ry="30" fill="none" stroke="#F7D774" strokeOpacity="0.55" strokeWidth="1.5" />
        <ellipse cx="50" cy="58" rx="12" ry="30" fill="none" stroke="#F7D774" strokeOpacity="0.4" strokeWidth="1" />
        <text x="50" y="67" textAnchor="middle" fontSize="24" fontWeight="700" fill="#F7D774" fontFamily="serif">春</text>
        <rect x="24" y="86" width="52" height="8" rx="3" fill="#F7D774" />
        <line x1="42" y1="94" x2="38" y2="128" stroke="#F7D774" strokeWidth="1.8" />
        <line x1="50" y1="94" x2="50" y2="140" stroke="#D91E2A" strokeWidth="2" />
        <line x1="58" y1="94" x2="62" y2="128" stroke="#F7D774" strokeWidth="1.8" />
        <circle cx="50" cy="146" r="4" fill="#F7D774" />
      </svg>

      {/* 右下角羊年剪纸：卷角羊头线稿 */}
      <svg className="festive-ram" viewBox="0 0 220 220" width="190" height="190" fill="none" stroke="#F7D774" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <g className="festive-ram-horns">
          {/* 左卷角 */}
          <path d="M96 84 C 70 58 26 66 22 104 C 19 134 48 156 76 144 C 98 134 100 106 82 96 C 70 90 56 98 58 112" />
          {/* 右卷角 */}
          <path d="M124 84 C 150 58 194 66 198 104 C 201 134 172 156 144 144 C 122 134 120 106 138 96 C 150 90 164 98 162 112" />
          {/* 羊脸 */}
          <path d="M110 90 C 92 90 78 106 80 130 C 82 154 96 174 110 182 C 124 174 138 154 140 130 C 142 106 128 90 110 90 Z" fill="#B3121F" fillOpacity="0.35" />
          {/* 耳朵 */}
          <path d="M82 108 C 66 104 56 112 54 124" />
          <path d="M138 108 C 154 104 164 112 166 124" />
          {/* 眼睛与鼻 */}
          <circle cx="98" cy="126" r="3.2" fill="#F7D774" stroke="none" />
          <circle cx="122" cy="126" r="3.2" fill="#F7D774" stroke="none" />
          <path d="M104 160 Q110 166 116 160" />
          <path d="M110 182 L110 196" />
        </g>
      </svg>

      {/* 金色光点，缓慢漂浮 */}
      <span className="festive-spark" style={{ left: '18%', top: '28%', animationDelay: '0s' }} />
      <span className="festive-spark" style={{ left: '72%', top: '22%', animationDelay: '1.4s' }} />
      <span className="festive-spark" style={{ left: '84%', top: '62%', animationDelay: '2.2s' }} />
      <span className="festive-spark" style={{ left: '10%', top: '70%', animationDelay: '3.1s' }} />
      <span className="festive-spark" style={{ left: '50%', top: '14%', animationDelay: '0.7s' }} />

      {/* 金色祥云纹带（顶部） */}
      <svg className="festive-cloud-band" viewBox="0 0 1200 70" preserveAspectRatio="none">
        <path d="M0 46 Q30 18 60 46 T120 46 T180 46 T240 46 T300 46 T360 46 T420 46 T480 46 T540 46 T600 46 T660 46 T720 46 T780 46 T840 46 T900 46 T960 46 T1020 46 T1080 46 T1140 46 T1200 46" fill="none" stroke="#F7D774" strokeWidth="2" strokeOpacity="0.55" />
      </svg>
    </div>
  )
}
