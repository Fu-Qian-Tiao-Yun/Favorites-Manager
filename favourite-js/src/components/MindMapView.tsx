import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Button, Tooltip } from 'antd'
import { ZoomInOutlined, ZoomOutOutlined, FullscreenOutlined, FileTextOutlined, LinkOutlined, FileOutlined, CaretDownOutlined, CaretRightOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import { Folder, Item } from '../core/database'
import { useUIStore, useAccentColor } from '../stores/uiStore'
import { highlightText } from '../utils/highlight'
import { getPresetCover, isGradientCover, isPresetCover, proxiedCoverUrl } from '../utils/presetCovers'

// Colors per the spec: folder red, category/type green, item blue + gray details
const FOLDER_COLOR = '#F5222D'
const GROUP_COLOR = '#52C41A'
const ITEM_COLOR = '#1890FF'
const DETAIL_COLOR = '#999999'

// Compact layout constants (radial: depth -> distance from the center)
const LEVEL_GAP = 112
const PADDING = 24
// Space outside the node boxes (summary button room)
const BUTTON_EXTRA = 16
// Minimum gap between adjacent item cards on the same ring
const MIN_TANGENTIAL = 126

type NodeKind = 'folder' | 'category' | 'type' | 'item'

const DEPTH_OF: Record<NodeKind, number> = {
  folder: 0,
  category: 1,
  type: 2,
  item: 3,
}

const widthFor = (kind: NodeKind): number => {
  switch (kind) {
    case 'folder': return 136
    case 'category': return 104
    case 'type': return 78
    case 'item': return 124
  }
}

const heightFor = (kind: NodeKind): number => {
  switch (kind) {
    case 'folder': return 40
    case 'category': return 34
    case 'type': return 30
    case 'item': return 84
  }
}

interface MindNode {
  id: string
  kind: NodeKind
  label: string
  item?: Item
  children: MindNode[]
  angle: number
  x: number
  y: number
}

interface MindMapViewProps {
  folder?: Folder | null
  items: Item[]
  /** Called when an item node is clicked (e.g. jump back to the list view) */
  onItemClick?: (item: Item) => void
  /** Called when the summary button on an item node is clicked */
  onViewSummary?: (item: Item) => void
  /** Current search query - highlights matched text */
  searchQuery?: string
}

/** Small deterministic pseudo-random generator from a string seed */
const seeded = (seed: string, salt: number): number => {
  let h = 2166136261 ^ salt
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h % 10000) / 10000
}

const exitKeyframes = `
@keyframes mind-node-exit {
  from { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  to { opacity: 0; transform: translate(-50%, -50%) scale(0.5); }
}
`

export default function MindMapView({
  folder,
  items,
  onItemClick,
  onViewSummary,
  searchQuery,
}: MindMapViewProps) {
  const { t } = useTranslation()
  const { darkMode } = useUIStore()
  const themeColor = useAccentColor()

  // Collapsed branches: clicking a folder / category / type node toggles it
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  // Hovered card: scaled up like a balloon being picked
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  // Zoom state for the view (0.1x - 3x)
  const [zoom, setZoom] = useState(1)
  // Fractional viewport center before a zoom, so the view stays anchored
  const centerRef = useRef<{ fx: number; fy: number } | null>(null)

  // Left-button drag to pan the scrollable canvas
  const scrollRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{
    sx: number; sy: number; sl: number; st: number; moved: boolean
  } | null>(null)
  // Clicks within this window after a drag are treated as part of the drag
  const suppressUntilRef = useRef(0)

  useEffect(() => {
    if (!dragging) return
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current
      const el = scrollRef.current
      if (!d || !el) return
      const dx = e.clientX - d.sx
      const dy = e.clientY - d.sy
      if (!d.moved && Math.hypot(dx, dy) > 5) d.moved = true
      if (d.moved) {
        el.scrollLeft = d.sl - dx
        el.scrollTop = d.st - dy
      }
    }
    const onUp = () => {
      if (dragRef.current?.moved) suppressUntilRef.current = Date.now() + 300
      dragRef.current = null
      setDragging(false)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [dragging])

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const el = scrollRef.current
    if (!el) return
    dragRef.current = {
      sx: e.clientX,
      sy: e.clientY,
      sl: el.scrollLeft,
      st: el.scrollTop,
      moved: false,
    }
    setDragging(true)
  }

  const zoomBy = (factor: number) => {
    const el = scrollRef.current
    if (el) {
      centerRef.current = {
        fx: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
        fy: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
      }
    }
    setZoom(z => Math.min(3, Math.max(0.1, z * factor)))
  }

  const zoomToFit = () => {
    const el = scrollRef.current
    if (!el || !layout) return
    const fit = Math.min(el.clientWidth / layout.width, el.clientHeight / layout.height, 1)
    centerRef.current = { fx: 0.5, fy: 0.5 }
    setZoom(Math.max(0.1, fit))
  }

  // Keep the same point under the viewport center after a zoom
  useEffect(() => {
    const c = centerRef.current
    if (!c) return
    centerRef.current = null
    const el = scrollRef.current
    if (!el) return
    el.scrollLeft = c.fx * el.scrollWidth - el.clientWidth / 2
    el.scrollTop = c.fy * el.scrollHeight - el.clientHeight / 2
  }, [zoom])

  // Ctrl + mouse wheel zooms (native non-passive listener so preventDefault works)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const tree = useMemo(() => {
    if (!folder) return null

    const root: MindNode = {
      id: 'folder',
      kind: 'folder',
      label: folder.name || t('untitled'),
      angle: 0,
      x: 0,
      y: 0,
      children: [],
    }

    // Group items by category, then by item type
    const byCategory = new Map<string, Item[]>()
    for (const item of items) {
      const key = item.category || ''
      const list = byCategory.get(key) || []
      list.push(item)
      byCategory.set(key, list)
    }

    const sortedCategories = Array.from(byCategory.keys()).sort((a, b) => {
      if (!a) return 1 // uncategorized last
      if (!b) return -1
      return a.localeCompare(b)
    })

    let seq = 0
    for (const category of sortedCategories) {
      const catItems = byCategory.get(category)!
      const catNode: MindNode = {
        id: `cat-${seq++}`,
        kind: 'category',
        label: category ? (t(`category_${category.toLowerCase()}`) || category) : t('uncategorized'),
        angle: 0,
        x: 0,
        y: 0,
        children: [],
      }

      for (const itemType of ['link', 'file'] as const) {
        const typeItems = catItems.filter(item => item.item_type === itemType)
        if (typeItems.length === 0) continue

        const typeNode: MindNode = {
          id: `type-${seq++}`,
          kind: 'type',
          label: itemType === 'link' ? t('type_link') : t('type_file'),
          angle: 0,
          x: 0,
          y: 0,
          children: typeItems.map(item => ({
            id: `item-${item.id}`,
            kind: 'item' as const,
            label: item.title || item.url || t('untitled'),
            item,
            angle: 0,
            x: 0,
            y: 0,
            children: [],
          })),
        }
        catNode.children.push(typeNode)
      }

      if (catNode.children.length > 0) root.children.push(catNode)
    }

    return root
  }, [folder, items, t])

  const layout = useMemo(() => {
    if (!tree) return null

    const isLeaf = (n: MindNode): boolean => n.children.length === 0 || collapsed.has(n.id)

    // Count visible leaves; a collapsed node acts as one leaf
    let leafCount = 0
    const countLeaves = (n: MindNode): void => {
      if (isLeaf(n)) leafCount++
      else n.children.forEach(countLeaves)
    }
    countLeaves(tree)
    if (leafCount === 0) leafCount = 1

    const BASE_STEP = (Math.PI * 16) / 180 // 16° per branch
    const step = Math.min(BASE_STEP, (2 * Math.PI) / leafCount)
    const span = (leafCount - 1) * step
    const startAngle = -Math.PI / 2 - span / 2 // fan centered at the top
    // Balloon layers: leaves are spread over several concentric layers so the
    // outer ball looks dense (layers inside layers). Adjacent leaves sit on
    // different layers, so the same-layer angular gap is LAYERS times larger;
    // the base radius only needs to fit the leaves of one layer.
    const BALLOON_LAYERS = 4
    const LAYER_STEP = 72
    const BRANCH_SPREAD = 24
    const perLayer = Math.max(1, Math.ceil(leafCount / BALLOON_LAYERS))
    const sameLayerStep = Math.min(Math.PI, step * BALLOON_LAYERS)
    const neededRadius = perLayer > 1 ? MIN_TANGENTIAL / (2 * Math.sin(sameLayerStep / 2)) : 0
    const itemRadius = Math.max(3 * LEVEL_GAP, neededRadius)
    const radiusFor = (depth: number) => (itemRadius / 3) * depth

    const circularMean = (angles: number[]): number => {
      let sx = 0
      let sy = 0
      for (const a of angles) {
        sx += Math.cos(a)
        sy += Math.sin(a)
      }
      return Math.atan2(sy, sx)
    }

    let leafIndex = 0
    const assignAngle = (n: MindNode): void => {
      if (isLeaf(n)) {
        n.angle = startAngle + leafIndex * step
        leafIndex++
        return
      }
      n.children.forEach(assignAngle)
      n.angle = circularMean(n.children.map(c => c.angle))
    }
    assignAngle(tree)

    // Balloon spread: leaf cards float outward across several layers at
    // different distances, so they pack densely from the inner ring to the
    // outer ring instead of all sitting on one circle.
    const layerByLeaf = new Map<string, number>()
    let layerSeq = 0
    const setLayer = (n: MindNode): void => {
      if (isLeaf(n)) {
        layerByLeaf.set(n.id, layerSeq % BALLOON_LAYERS)
        layerSeq++
        return
      }
      n.children.forEach(setLayer)
    }
    setLayer(tree)

    // Point where the ray from (cx,cy) toward (tx,ty) exits the box
    const borderPoint = (cx: number, cy: number, hw: number, hh: number, tx: number, ty: number) => {
      const dx = tx - cx
      const dy = ty - cy
      const s = Math.min(
        dx !== 0 ? hw / Math.abs(dx) : Infinity,
        dy !== 0 ? hh / Math.abs(dy) : Infinity,
      )
      const k = s === Infinity ? 0 : s
      return { x: cx + dx * k, y: cy + dy * k }
    }

    const nodes: MindNode[] = []
    const edges: Array<{ x1: number; y1: number; x2: number; y2: number }> = []
    const collect = (n: MindNode) => {
      const depth = DEPTH_OF[n.kind]
      let radius = radiusFor(depth)
      if (isLeaf(n) && depth > 0) {
        const layer = layerByLeaf.get(n.id) ?? 0
        radius += layer * LAYER_STEP + seeded(n.id, 9) * 10
      } else if (depth > 0) {
        radius += seeded(n.id, 9) * BRANCH_SPREAD
      }
      n.x = Math.cos(n.angle) * radius
      n.y = Math.sin(n.angle) * radius
      nodes.push(n)
      if (isLeaf(n)) return
      n.children.forEach(child => {
        collect(child) // resolve the child's position before clipping the edge
        const p = borderPoint(n.x, n.y, widthFor(n.kind) / 2, heightFor(n.kind) / 2, child.x, child.y)
        const c = borderPoint(child.x, child.y, widthFor(child.kind) / 2, heightFor(child.kind) / 2, n.x, n.y)
        edges.push({ x1: p.x, y1: p.y, x2: c.x, y2: c.y })
      })
    }
    collect(tree)

    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const n of nodes) {
      const hw = widthFor(n.kind) / 2
      const hh = heightFor(n.kind) / 2
      minX = Math.min(minX, n.x - hw)
      maxX = Math.max(maxX, n.x + hw)
      minY = Math.min(minY, n.y - hh)
      maxY = Math.max(maxY, n.y + hh)
    }
    if (minX === Infinity) {
      minX = 0
      maxX = 136
      minY = 0
      maxY = 40
    }
    const margin = PADDING + BUTTON_EXTRA
    const offsetX = margin - minX
    const offsetY = margin - minY
    nodes.forEach(n => {
      n.x += offsetX
      n.y += offsetY
    })
    edges.forEach(e => {
      e.x1 += offsetX
      e.y1 += offsetY
      e.x2 += offsetX
      e.y2 += offsetY
    })

    return {
      nodes,
      edges,
      width: maxX - minX + margin * 2,
      height: maxY - minY + margin * 2,
    }
  }, [tree, collapsed])

  // Keep recently hidden nodes around briefly so collapse fades out smoothly
  const prevNodesRef = useRef<Array<{ id: string; kind: NodeKind; x: number; y: number }>>([])
  const [exiting, setExiting] = useState<Array<{ id: string; kind: NodeKind; x: number; y: number }>>([])
  useEffect(() => {
    const current = layout?.nodes || []
    const currentIds = new Set(current.map(n => n.id))
    const gone = prevNodesRef.current.filter(n => !currentIds.has(n.id))
    prevNodesRef.current = current.map(n => ({ id: n.id, kind: n.kind, x: n.x, y: n.y }))
    if (gone.length === 0) return
    setExiting(prev => [...prev.filter(p => !gone.some(g => g.id === p.id)), ...gone])
    const timer = setTimeout(() => {
      setExiting(prev => prev.filter(p => !gone.some(g => g.id === p.id)))
    }, 420)
    return () => clearTimeout(timer)
  }, [layout])

  if (!tree || !layout) return null

  const nodeFill = darkMode ? '#262626' : '#ffffff'
  const edgeColor = darkMode ? '#595959' : '#d9d9d9'
  const branchColor = (kind: NodeKind) => (kind === 'folder' ? FOLDER_COLOR : GROUP_COLOR)

  const handleItemOpen = (item: Item) => {
    if (Date.now() < suppressUntilRef.current) return
    onItemClick?.(item)
  }

  const handleToggle = (id: string) => {
    if (Date.now() < suppressUntilRef.current) return
    setCollapsed(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const itemCoverStyle = (item: Item): CSSProperties => {
    const preset = getPresetCover(item.cover_path)
    if (isPresetCover(item.cover_path)) {
      return { background: preset?.color || '#8C8C8C' }
    }
    if (isGradientCover(item.cover_path) && item.cover_path) {
      return { background: item.cover_path }
    }
    if (item.cover_path) {
      return { background: `url(${proxiedCoverUrl(item.cover_path)}) center/cover no-repeat` }
    }
    return { background: item.item_type === 'link' ? `${themeColor}20` : '#52c41a20' }
  }

  const floatStyle = (id: string): CSSProperties => {
    const fx = 2 + seeded(id, 1) * 5
    const fy = 2 + seeded(id, 2) * 5
    const fr = 0.4 + seeded(id, 3) * 1.1
    const dur = 4.2 + seeded(id, 4) * 3.5
    const delay = seeded(id, 5) * 4
    return {
      width: '100%',
      height: '100%',
      animationDuration: `${dur.toFixed(2)}s`,
      animationDelay: `-${delay.toFixed(2)}s`,
      ['--fx' as string]: `${fx.toFixed(2)}px`,
      ['--fy' as string]: `${fy.toFixed(2)}px`,
      ['--fr' as string]: `${fr.toFixed(2)}deg`,
    } as CSSProperties
  }

  return (
    <div style={{ position: 'relative', height: '100%' }}>
      <style>{exitKeyframes}</style>
      <div
        ref={scrollRef}
        onMouseDown={onMouseDown}
        style={{
          height: '100%',
          overflow: 'auto',
          padding: 8,
          cursor: dragging ? 'grabbing' : 'grab',
          userSelect: dragging ? 'none' : undefined,
        }}
      >
        {/* Outer size follows the zoom so scrollbars match the scaled map */}
        <div style={{ position: 'relative', width: layout.width * zoom, height: layout.height * zoom }}>
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: layout.width,
              height: layout.height,
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
            }}
          >
            {/* Connecting edges */}
            <svg
              width={layout.width}
              height={layout.height}
              style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
            >
              {layout.edges.map((edge, index) => {
                const mx = (edge.x1 + edge.x2) / 2
                return (
                  <path
                    key={`edge-${index}`}
                    d={`M ${edge.x1} ${edge.y1} C ${mx} ${edge.y1}, ${mx} ${edge.y2}, ${edge.x2} ${edge.y2}`}
                    fill="none"
                    stroke={edgeColor}
                    strokeWidth={1.5}
                    strokeLinecap="round"
                  />
                )
              })}
            </svg>

            {/* Exiting nodes: fade out smoothly when a branch collapses */}
            {exiting.map(node => (
              <div
                key={`exit-${node.id}`}
                style={{
                  position: 'absolute',
                  left: node.x,
                  top: node.y,
                  width: widthFor(node.kind),
                  height: heightFor(node.kind),
                  transform: 'translate(-50%, -50%) scale(0.5)',
                  opacity: 0,
                  borderRadius: node.kind === 'item' ? 10 : 14,
                  border: `2px solid ${node.kind === 'item' ? ITEM_COLOR : branchColor(node.kind)}`,
                  background: nodeFill,
                  animation: 'mind-node-exit 0.35s ease forwards',
                  pointerEvents: 'none',
                }}
              />
            ))}

            {/* Nodes */}
            {layout.nodes.map(node => {
              const isItem = node.kind === 'item'
              const width = widthFor(node.kind)
              const height = heightFor(node.kind)
              const color = isItem ? ITEM_COLOR : branchColor(node.kind)
              const hasChildren = node.children.length > 0
              const isCollapsed = collapsed.has(node.id)

              return (
                <div
                  key={node.id}
                  className="mind-node mind-node-enter"
                  title={node.label}
                  onClick={isItem && node.item ? () => handleItemOpen(node.item!) : () => handleToggle(node.id)}
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(prev => (prev === node.id ? null : prev))}
                  style={{
                    position: 'absolute',
                    left: node.x,
                    top: node.y,
                    width,
                    height,
                    transform: 'translate(-50%, -50%)',
                    zIndex: hoveredId === node.id ? 30 : (isItem ? 4 : 2),
                    cursor: dragging ? 'grabbing' : (isItem ? 'pointer' : 'pointer'),
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      transform: hoveredId === node.id ? 'scale(1.15)' : 'scale(1)',
                      transition: 'transform 0.2s ease',
                    }}
                  >
                  <div className="mind-node-float" style={floatStyle(node.id)}>
                    {isItem && node.item ? (
                      /* Item node: same style as the list item card, narrower, no action buttons,
                         summary button moved inside the card at the bottom-right */
                      <div
                        style={{
                          position: 'relative',
                          width: '100%',
                          height: '100%',
                          borderRadius: 10,
                          overflow: 'hidden',
                          border: `1.5px solid ${color}`,
                          background: darkMode ? '#262626' : '#ffffff',
                          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.18)',
                          boxSizing: 'border-box',
                        }}
                      >
                        <div
                          style={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            ...itemCoverStyle(node.item),
                          }}
                        >
                          {(() => {
                            const preset = getPresetCover(node.item.cover_path)
                            if (isPresetCover(node.item.cover_path) && preset?.icon) {
                              const CoverIcon = preset.icon
                              return <CoverIcon style={{ fontSize: '1.75rem', color: 'rgba(255,255,255,0.92)' }} />
                            }
                            if (!node.item.cover_path || isGradientCover(node.item.cover_path)) {
                              const TypeIcon = node.item.item_type === 'link' ? LinkOutlined : FileOutlined
                              return (
                                <TypeIcon
                                  style={{
                                    fontSize: '1.75rem',
                                    color: isGradientCover(node.item.cover_path)
                                      ? 'rgba(255,255,255,0.92)'
                                      : (node.item.item_type === 'link' ? themeColor : '#52c41a'),
                                  }}
                                />
                              )
                            }
                            return null
                          })()}
                        </div>

                        {/* Frosted glass title area */}
                        <div
                          style={{
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            bottom: 0,
                            zIndex: 2,
                            padding: '0.3rem 0.375rem',
                            minHeight: '2rem',
                            display: 'flex',
                            alignItems: 'flex-end',
                            background: darkMode ? 'rgba(24, 24, 24, 0.78)' : 'rgba(255, 255, 255, 0.82)',
                            backdropFilter: 'blur(8px)',
                            WebkitBackdropFilter: 'blur(8px)',
                          }}
                        >
                          <div
                            style={{
                              fontSize: '0.6875rem',
                              fontWeight: 600,
                              lineHeight: 1.25,
                              color: darkMode ? '#fff' : '#333',
                              paddingRight: onViewSummary ? '1.4rem' : 0,
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              wordBreak: 'break-word',
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {highlightText(node.label, searchQuery || '')}
                          </div>
                        </div>

                        {/* Summary button: inside the card, bottom-right */}
                        {onViewSummary && (
                          <button
                            title={t('view_details')}
                            onClick={(e) => {
                              e.stopPropagation()
                              if (Date.now() < suppressUntilRef.current) return
                              onViewSummary(node.item!)
                            }}
                            style={{
                              position: 'absolute',
                              right: 5,
                              bottom: 5,
                              zIndex: 3,
                              width: 20,
                              height: 20,
                              padding: 0,
                              borderRadius: 6,
                              border: `1px solid ${themeColor}`,
                              background: darkMode ? 'rgba(38, 38, 38, 0.9)' : 'rgba(255, 255, 255, 0.92)',
                              color: themeColor,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 11,
                              cursor: 'pointer',
                            }}
                          >
                            <FileTextOutlined />
                          </button>
                        )}
                      </div>
                    ) : (
                      /* Folder / category / type branch node */
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          borderRadius: node.kind === 'folder' ? 18 : 12,
                          border: `2px solid ${color}`,
                          background: nodeFill,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                          padding: '0 6px',
                          boxSizing: 'border-box',
                          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.12)',
                          color,
                        }}
                      >
                        <span
                          style={{
                            fontSize: node.kind === 'folder' ? '0.75rem' : '0.6875rem',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {highlightText(node.label, searchQuery || '')}
                        </span>
                        {hasChildren && (
                          <span style={{ fontSize: '0.5625rem', flexShrink: 0, color: DETAIL_COLOR, display: 'inline-flex' }}>
                            {isCollapsed ? <CaretRightOutlined /> : <CaretDownOutlined />}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Zoom controls (floating, always visible) */}
      <div
        style={{
          position: 'absolute',
          top: 8,
          right: 8,
          zIndex: 5,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: 4,
          borderRadius: 8,
          background: darkMode ? 'rgba(38, 38, 38, 0.92)' : 'rgba(255, 255, 255, 0.92)',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
        }}
      >
        <Tooltip title={t('zoom_out')}>
          <Button size="small" icon={<ZoomOutOutlined />} onClick={() => zoomBy(1 / 1.25)} />
        </Tooltip>
        <span style={{ fontSize: '0.75rem', minWidth: '2.75rem', textAlign: 'center', color: darkMode ? '#ccc' : '#555' }}>
          {Math.round(zoom * 100)}%
        </span>
        <Tooltip title={t('zoom_in')}>
          <Button size="small" icon={<ZoomInOutlined />} onClick={() => zoomBy(1.25)} />
        </Tooltip>
        <Tooltip title={t('fit_view')}>
          <Button size="small" icon={<FullscreenOutlined />} onClick={zoomToFit} />
        </Tooltip>
      </div>
    </div>
  )
}
