import { useCallback, useEffect, useRef, useState } from 'react'

const DEFAULT_ASSETS = {
  woodfish: './assets/woodfish-default.png',
  mallet: './assets/woodfish-mallet.png',
}

const CREATURES = [
  { id: 'pikachu', name: '皮卡丘', src: './assets/preset-pikachu-clean.png' },
  { id: 'squirtle', name: '杰尼龟', src: './assets/preset-squirtle-clean.png' },
  { id: 'whale', name: '鲸鱼', src: './assets/preset-whale-clean.png' },
]

const BUILTIN_PRESETS = [
  {
    id: 'woodfish',
    name: '木鱼敲击',
    action: 'strike',
    assets: DEFAULT_ASSETS,
    copy: { scoreLabel: '功德', blessingText: '功德 +1', tapHint: '轻敲一下 · 长按拖动' },
  },
  {
    id: 'cat',
    name: '猫咪逗趣',
    action: 'tease',
    assets: { woodfish: './assets/preset-cat.png', mallet: './assets/preset-cat-teaser.png' },
    copy: { scoreLabel: '好感', blessingText: '好感 +1', tapHint: '轻点逗猫 · 长按拖动' },
  },
  {
    id: 'fishing',
    name: '池塘钓鱼',
    action: 'cast',
    assets: { woodfish: './assets/preset-pond.png', mallet: './assets/preset-fishing-rod.png' },
    copy: { scoreLabel: '空军', blessingText: '空军 +1', tapHint: '轻点甩杆 · 长按拖动' },
  },
  {
    id: 'creatures',
    name: '宝可梦轮换',
    action: 'summon',
    assets: { woodfish: CREATURES[0].src, mallet: './assets/preset-capture-ball.png' },
    copy: { scoreLabel: '好感', blessingText: '好感 +1', tapHint: '左键拍拍 · 右键收回' },
  },
]

const ACTION_OPTIONS = [
  { value: 'strike', label: '敲击' },
  { value: 'tease', label: '逗猫棒' },
  { value: 'cast', label: '甩杆' },
]

const ACTION_LABELS = {
  ...Object.fromEntries(ACTION_OPTIONS.map(({ value, label }) => [value, label])),
  summon: '收回 / 召唤',
}
const ACTION_ARIA_LABELS = {
  strike: '敲一下木鱼；长按可拖动桌宠',
  tease: '挥动逗猫棒；长按可拖动桌宠',
  cast: '甩动鱼竿；长按可拖动桌宠',
}
const ACTION_DURATIONS = { strike: 230, tease: 440, cast: 640 }

const COPY_STORAGE_KEY = 'woodfish-pet-copy:v2'
const TRANSFORM_STORAGE_KEY = 'woodfish-pet-image-transforms:v1'
const TOOLBAR_STORAGE_KEY = 'woodfish-pet-toolbar-collapsed:v1'
const SCALE_STORAGE_KEY = 'woodfish-pet-scale:v1'
const ACTIVE_PRESET_KEY = 'woodfish-pet-active-preset:v1'
const BROWSER_PRESETS_KEY = 'woodfish-pet-browser-presets:v1'
const CREATURE_STORAGE_KEY = 'woodfish-pet-current-creature:v1'
const CUSTOM_PRESET_SLOT_COUNT = 2
const MIN_SCALE = 0.65
const MAX_SCALE = 1.5
const PET_HEIGHT = 242
const PET_COLLAPSED_HEIGHT = 196
const SCALE_PERCENTAGES = Array.from({ length: 18 }, (_, index) => 65 + index * 5)
const DEFAULT_IMAGE_TRANSFORM = { x: 0, y: 0, rotation: 0, scale: 100 }
const TRANSFORM_CONTROLS = [
  { key: 'x', label: 'X', suffix: 'px', min: -120, max: 120, step: 1 },
  { key: 'y', label: 'Y', suffix: 'px', min: -120, max: 120, step: 1 },
  { key: 'rotation', label: '旋转', suffix: '°', min: -180, max: 180, step: 1 },
  { key: 'scale', label: '缩放', suffix: '%', min: 50, max: 200, step: 1 },
]

const DEFAULT_COPY = {
  scoreLabel: '功德',
  blessingText: '功德 +1',
  tapHint: '轻敲一下 · 长按拖动',
}

const COPY_FIELDS = [
  ['scoreLabel', '计数名称'],
  ['blessingText', '敲击浮字'],
  ['tapHint', '底部提示'],
]

function readSavedCopy() {
  try {
    const saved = JSON.parse(localStorage.getItem(COPY_STORAGE_KEY) ?? '{}')
    return Object.fromEntries(
      Object.entries(DEFAULT_COPY).map(([key, fallback]) => [key, typeof saved[key] === 'string' ? saved[key] : fallback]),
    )
  } catch {
    return DEFAULT_COPY
  }
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(Math.max(number, min), max) : fallback
}

function normalizeImageTransform(value) {
  return {
    x: clampNumber(value?.x, -120, 120, 0),
    y: clampNumber(value?.y, -120, 120, 0),
    rotation: clampNumber(value?.rotation, -180, 180, 0),
    scale: clampNumber(value?.scale, 50, 200, 100),
  }
}

function normalizeTransforms(value) {
  return {
    woodfish: normalizeImageTransform(value?.woodfish),
    mallet: normalizeImageTransform(value?.mallet),
  }
}

function readSavedTransforms() {
  try {
    return normalizeTransforms(JSON.parse(localStorage.getItem(TRANSFORM_STORAGE_KEY) ?? '{}'))
  } catch {
    return normalizeTransforms()
  }
}

function imageTransformStyle(transform) {
  return {
    '--asset-offset-x': `${transform.x}px`,
    '--asset-offset-y': `${transform.y}px`,
    '--asset-rotation': `${transform.rotation}deg`,
    '--asset-scale': transform.scale / 100,
  }
}

function readSavedCreatureIndex() {
  const savedId = localStorage.getItem(CREATURE_STORAGE_KEY)
  const index = CREATURES.findIndex(({ id }) => id === savedId)
  return index >= 0 ? index : 0
}

function createCreatureShuffle(currentIndex) {
  const queue = CREATURES.map((_, index) => index)
  for (let index = queue.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[queue[index], queue[swapIndex]] = [queue[swapIndex], queue[index]]
  }
  if (queue.length > 1 && queue[0] === currentIndex) {
    ;[queue[0], queue[1]] = [queue[1], queue[0]]
  }
  return queue
}

const bridge = window.woodfishDesktop ?? {
  getAssets: async () => ({ woodfish: null, mallet: null }),
  chooseImage: async () => ({ ok: false, error: '请在 Windows 桌宠中更换图片' }),
  resetImage: async () => true,
  getPresets: async () => {
    try {
      return JSON.parse(localStorage.getItem(BROWSER_PRESETS_KEY) ?? '[]')
    } catch {
      return []
    }
  },
  savePreset: async (preset) => {
    try {
      const saved = JSON.parse(localStorage.getItem(BROWSER_PRESETS_KEY) ?? '[]')
      const slot = Number(preset.slot)
      if (!Number.isInteger(slot) || slot < 1 || slot > CUSTOM_PRESET_SLOT_COUNT) return { ok: false, error: '请选择自定义预设槽位' }
      const next = { ...preset, slot, id: `custom-slot-${slot}` }
      const remaining = Array.isArray(saved) ? saved.filter((item) => item?.slot !== slot) : []
      localStorage.setItem(BROWSER_PRESETS_KEY, JSON.stringify([...remaining, next].sort((a, b) => a.slot - b.slot)))
      return { ok: true, preset: next }
    } catch {
      return { ok: false, error: '浏览器预览无法保存更多图片预设' }
    }
  },
  setExpanded: async () => true,
  setToolbarCollapsed: async () => true,
  getScale: async () => Number(localStorage.getItem(SCALE_STORAGE_KEY) ?? '1'),
  setScale: async (scale) => {
    const next = Math.min(Math.max(Number(scale) || 1, MIN_SCALE), MAX_SCALE)
    localStorage.setItem(SCALE_STORAGE_KEY, String(next))
    return next
  },
  onScaleChanged: () => () => {},
  setIgnoreMouseEvents: () => {},
  startDrag: () => {},
  moveDrag: () => {},
  endDrag: () => {},
  startResize: () => {},
  moveResize: () => {},
  endResize: () => {},
  quit: async () => {},
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9.7 2.6h4.6l.5 2a8 8 0 0 1 1.4.8l2-.6 2.3 4-1.5 1.4a8 8 0 0 1 0 1.6l1.5 1.4-2.3 4-2-.6a8 8 0 0 1-1.4.8l-.5 2H9.7l-.5-2a8 8 0 0 1-1.4-.8l-2 .6-2.3-4L5 11.8a8 8 0 0 1 0-1.6L3.5 8.8l2.3-4 2 .6a8 8 0 0 1 1.4-.8l.5-2ZM12 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6.7 5.3 5.3 5.3 5.3-5.3 1.4 1.4-5.3 5.3 5.3 5.3-1.4 1.4-5.3-5.3-5.3 5.3-1.4-1.4 5.3-5.3-5.3-5.3 1.4-1.4Z" />
    </svg>
  )
}

function ResizeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M13.5 4H20v6.5h-2V7.4l-4.9 4.9-1.4-1.4L16.6 6h-3.1V4ZM10.9 11.7l1.4 1.4L7.4 18h3.1v2H4v-6.5h2v3.1l4.9-4.9Z" />
    </svg>
  )
}

function TransformSettings({ label, value, onChange, onReset }) {
  return (
    <div className="transform-settings" aria-label={`${label}变换设置`}>
      <div className="transform-heading">
        <span>位置与变换</span>
        <button type="button" onClick={onReset} aria-label={`复位${label}位置与变换`}>复位</button>
      </div>
      <div className="transform-grid">
        {TRANSFORM_CONTROLS.map((control) => (
          <label className="transform-control" key={control.key}>
            <span>{control.label}</span>
            <input
              type="range"
              min={control.min}
              max={control.max}
              step={control.step}
              value={value[control.key]}
              onChange={(event) => onChange(control.key, Number(event.currentTarget.value))}
              aria-label={`${label}${control.label}`}
            />
            <span className="transform-number">
              <input
                type="number"
                min={control.min}
                max={control.max}
                step={control.step}
                value={value[control.key]}
                onChange={(event) => onChange(control.key, event.currentTarget.value)}
                aria-label={`${label}${control.label}数值`}
              />
              <small>{control.suffix}</small>
            </span>
          </label>
        ))}
      </div>
    </div>
  )
}

function ImageSetting({ label, hint, image, transform, onChoose, onReset, onTransformChange, onTransformReset, custom }) {
  return (
    <div className="asset-editor">
      <div className="asset-setting">
        <div className="asset-thumb"><img src={image} alt="" /></div>
        <div className="asset-copy">
          <strong>{label}</strong>
          <span>{custom ? '已使用自定义图片' : hint}</span>
        </div>
        <div className="asset-actions">
          <button type="button" className="small-button primary" onClick={onChoose} aria-label={`为${label}选择图片`}>换图</button>
          <button type="button" className="small-button" onClick={onReset} disabled={!custom} aria-label={`还原${label}默认图片`}>还原</button>
        </div>
      </div>
      <TransformSettings label={label} value={transform} onChange={onTransformChange} onReset={onTransformReset} />
    </div>
  )
}

function TextSettings({ copy, onChange, onReset }) {
  return (
    <div className="copy-editor">
      <div className="copy-editor-intro">
        <span>只修改设置面板收起后，桌面上会出现的文字。</span>
        <button type="button" onClick={onReset} aria-label="恢复全部默认文案">恢复默认</button>
      </div>
      {COPY_FIELDS.map(([key, label]) => (
        <label className="copy-field" key={key}>
          <span>{label}</span>
          <input
            type="text"
            value={copy[key]}
            maxLength={60}
            onChange={(event) => onChange(key, event.target.value)}
            aria-label={`编辑：${label}`}
          />
        </label>
      ))}
    </div>
  )
}

function ScaleSetting({ scale, onChange }) {
  const percentage = Math.round(scale * 100)

  return (
    <label className="scale-setting">
      <strong>桌宠缩放</strong>
      <select
        value={percentage}
        onChange={(event) => onChange(Number(event.currentTarget.value) / 100)}
        aria-label="桌宠缩放比例"
      >
        {SCALE_PERCENTAGES.map((value) => <option value={value} key={value}>{value}%</option>)}
      </select>
    </label>
  )
}

function PresetCard({ slot, preset, active, locked, saving, onApply, onSave }) {
  return (
    <div className={`preset-card ${active ? 'active' : ''} ${preset ? '' : 'is-empty'} ${preset?.action === 'summon' ? 'is-summon' : ''}`}>
      <span className="preset-slot" aria-label={`预设槽位 ${slot}`}>{slot}</span>
      {preset ? (
        <span className="preset-thumbs" aria-hidden="true">
          <img src={preset.assets.woodfish} alt="" />
          <img src={preset.assets.mallet} alt="" />
        </span>
      ) : <span className="preset-empty-art" aria-hidden="true">＋</span>}
      <span className="preset-copy">
        <strong>{preset?.name ?? `自定义槽位 ${slot}`}</strong>
        <small>{preset ? `${ACTION_LABELS[preset.action]} · ${locked ? '默认' : '自定义'}` : '保存图片、变换、动作和文案'}</small>
      </span>
      <span className="preset-actions">
        {preset ? (
          <button type="button" className="preset-use" onClick={() => onApply(preset)} aria-label={`使用预设：${preset.name}`}>
            {active ? '使用中' : '使用'}
          </button>
        ) : null}
        {!locked ? (
          <button type="button" className="preset-save-slot" onClick={onSave} disabled={saving}>
            {saving ? '保存中' : preset ? '覆盖' : '保存当前'}
          </button>
        ) : null}
      </span>
    </div>
  )
}

function PresetSettings({ activePresetId, currentAction, savedPresets, onApply, onSave }) {
  const [name, setName] = useState('')
  const [action, setAction] = useState(currentAction)
  const [savingSlot, setSavingSlot] = useState(null)

  useEffect(() => setAction(currentAction), [currentAction])

  const savePreset = async (customSlot, existingPreset) => {
    if (savingSlot !== null) return
    const visibleSlot = customSlot + BUILTIN_PRESETS.length
    if (existingPreset && !window.confirm(`覆盖槽位 ${visibleSlot} 的「${existingPreset.name}」吗？`)) return
    setSavingSlot(customSlot)
    const saved = await onSave(name.trim() || `我的预设 ${visibleSlot}`, action, customSlot)
    setSavingSlot(null)
    if (saved) setName('')
  }

  const customSlots = Array.from({ length: CUSTOM_PRESET_SLOT_COUNT }, (_, index) => index + 1).map((slot) => ({
    slot,
    preset: savedPresets.find((preset) => preset.slot === slot) ?? null,
  }))

  return (
    <div className="preset-settings">
      <div className="preset-save">
        <p>先填写名称和动作，再保存到下方任一自定义槽位</p>
        <div className="preset-save-row">
          <input
            type="text"
            value={name}
            maxLength={30}
            onChange={(event) => setName(event.currentTarget.value)}
            placeholder="预设名称（可留空）"
            aria-label="自定义预设名称"
          />
          <select value={action} onChange={(event) => setAction(event.currentTarget.value)} aria-label="自定义预设动作">
            {ACTION_OPTIONS.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
          </select>
        </div>
      </div>
      <div className="preset-list">
        {BUILTIN_PRESETS.map((preset, index) => (
          <PresetCard key={preset.id} slot={index + 1} preset={preset} active={preset.id === activePresetId} locked onApply={onApply} />
        ))}
        {customSlots.map(({ slot, preset }) => (
          <PresetCard
            key={slot}
            slot={slot + BUILTIN_PRESETS.length}
            preset={preset}
            active={preset?.id === activePresetId}
            saving={savingSlot === slot}
            onApply={onApply}
            onSave={() => savePreset(slot, preset)}
          />
        ))}
      </div>
    </div>
  )
}

function SettingsPanel({ activePresetId, assets, custom, copy, currentAction, savedPresets, scale, soundOn, transforms, onApplyPreset, onSavePreset, onScaleChange, onToggleSound, onChoose, onReset, onResetScore, onCopyChange, onCopyReset, onTransformChange, onTransformReset, onClose }) {
  const [activeTab, setActiveTab] = useState('appearance')

  return (
    <section className="settings-card" aria-label="桌宠设置">
      <header className="settings-header drag-region">
        <div>
          <span className="eyebrow">WOODFISH PET</span>
          <h1>桌宠小设置</h1>
        </div>
        <button type="button" className="icon-button no-drag" onClick={onClose} aria-label="收起设置">
          <CloseIcon />
        </button>
      </header>

      <div className="settings-tabs" role="tablist" aria-label="设置分类">
        <button type="button" role="tab" aria-selected={activeTab === 'appearance'} className={activeTab === 'appearance' ? 'active' : ''} onClick={() => setActiveTab('appearance')}>外观</button>
        <button type="button" role="tab" aria-selected={activeTab === 'presets'} className={activeTab === 'presets' ? 'active' : ''} onClick={() => setActiveTab('presets')}>预设</button>
        <button type="button" role="tab" aria-selected={activeTab === 'copy'} className={activeTab === 'copy' ? 'active' : ''} onClick={() => setActiveTab('copy')}>桌面文案</button>
      </div>

      <div className="settings-content">
        {activeTab === 'appearance' ? (
          <>
            <ScaleSetting scale={scale} onChange={onScaleChange} />
            <ImageSetting
              label="主体图片"
              hint="木鱼、猫咪或池塘"
              image={assets.woodfish}
              transform={transforms.woodfish}
              custom={custom.woodfish}
              onChoose={() => onChoose('woodfish')}
              onReset={() => onReset('woodfish')}
              onTransformChange={(key, value) => onTransformChange('woodfish', key, value)}
              onTransformReset={() => onTransformReset('woodfish')}
            />
            <ImageSetting
              label="动作图片"
              hint="木鱼锤、逗猫棒或鱼竿"
              image={assets.mallet}
              transform={transforms.mallet}
              custom={custom.mallet}
              onChoose={() => onChoose('mallet')}
              onReset={() => onReset('mallet')}
              onTransformChange={(key, value) => onTransformChange('mallet', key, value)}
              onTransformReset={() => onTransformReset('mallet')}
            />

            <p className="section-label spacing">偏好</p>
            <div className="preference-row">
              <span>敲击声音</span>
              <button
                type="button"
                className={`toggle ${soundOn ? 'is-on' : ''}`}
                onClick={onToggleSound}
                role="switch"
                aria-checked={soundOn}
                aria-label="切换敲击声音"
              >
                <span />
              </button>
            </div>
          </>
        ) : activeTab === 'presets' ? (
          <PresetSettings
            activePresetId={activePresetId}
            currentAction={currentAction}
            savedPresets={savedPresets}
            onApply={onApplyPreset}
            onSave={onSavePreset}
          />
        ) : (
          <TextSettings copy={copy} onChange={onCopyChange} onReset={onCopyReset} />
        )}
      </div>

      <footer className="settings-footer">
        <button type="button" className="footer-button" onClick={onResetScore} aria-label="清空互动计数">计数清零</button>
        <button type="button" className="footer-button danger" onClick={() => bridge.quit()} aria-label="退出桌宠">退出桌宠</button>
      </footer>
    </section>
  )
}

function playKnock() {
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (!AudioContext) return
  const context = new AudioContext()
  const now = context.currentTime
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  const filter = context.createBiquadFilter()
  oscillator.type = 'sine'
  oscillator.frequency.setValueAtTime(210, now)
  oscillator.frequency.exponentialRampToValueAtTime(115, now + 0.11)
  filter.type = 'lowpass'
  filter.frequency.value = 900
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.28, now + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16)
  oscillator.connect(filter).connect(gain).connect(context.destination)
  oscillator.start(now)
  oscillator.stop(now + 0.17)
  oscillator.addEventListener('ended', () => context.close())
}

function pointerScreenPoint(event) {
  return { x: event.screenX, y: event.screenY }
}

async function sourceToDataUrl(source) {
  if (source.startsWith('data:')) return source
  const response = await fetch(new URL(source, window.location.href))
  if (!response.ok) throw new Error('读取当前图片失败')
  const blob = await response.blob()
  return await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(reader.result), { once: true })
    reader.addEventListener('error', () => reject(new Error('转换当前图片失败')), { once: true })
    reader.readAsDataURL(blob)
  })
}

function App() {
  const [expanded, setExpanded] = useState(false)
  const [score, setScore] = useState(() => Number.parseInt(localStorage.getItem('woodfish-pet-score:v1') ?? '0', 10) || 0)
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem('woodfish-pet-sound:v1') !== 'off')
  const [copy, setCopy] = useState(readSavedCopy)
  const [transforms, setTransforms] = useState(readSavedTransforms)
  const [toolbarCollapsed, setToolbarCollapsed] = useState(() => localStorage.getItem(TOOLBAR_STORAGE_KEY) === 'true')
  const [windowScale, setWindowScale] = useState(1)
  const [assets, setAssets] = useState(DEFAULT_ASSETS)
  const [custom, setCustom] = useState({ woodfish: false, mallet: false })
  const [activePresetId, setActivePresetId] = useState('woodfish')
  const [savedPresets, setSavedPresets] = useState([])
  const [action, setAction] = useState('strike')
  const [striking, setStriking] = useState(false)
  const [patting, setPatting] = useState(false)
  const [creatureIndex, setCreatureIndex] = useState(readSavedCreatureIndex)
  const [summonPhase, setSummonPhase] = useState('idle')
  const [dragging, setDragging] = useState(false)
  const [resizing, setResizing] = useState(false)
  const strikeTimer = useRef(null)
  const patTimer = useRef(null)
  const summonRecallTimer = useRef(null)
  const summonReleaseTimer = useRef(null)
  const summonLocked = useRef(false)
  const creatureIndexRef = useRef(creatureIndex)
  const creatureQueueRef = useRef([])
  const dragGesture = useRef(null)
  const suppressClick = useRef(false)
  const resizeGesture = useRef(null)
  const ignoringMouse = useRef(false)

  useEffect(() => {
    Promise.all([bridge.getAssets(), bridge.getPresets()]).then(([savedAssets, presets]) => {
      const safePresets = Array.isArray(presets) ? presets : []
      setSavedPresets(safePresets)
      const storedPresetId = localStorage.getItem(ACTIVE_PRESET_KEY)
      const activePreset = [...BUILTIN_PRESETS, ...safePresets].find((preset) => preset.id === storedPresetId)
      if (activePreset) {
        const presetTransforms = normalizeTransforms(activePreset.transforms)
        setAssets(activePreset.assets)
        setAction(activePreset.action)
        setActivePresetId(activePreset.id)
        setCustom({ woodfish: false, mallet: false })
        setTransforms(presetTransforms)
        localStorage.setItem(TRANSFORM_STORAGE_KEY, JSON.stringify(presetTransforms))
        if (activePreset.copy) {
          setCopy(activePreset.copy)
          localStorage.setItem(COPY_STORAGE_KEY, JSON.stringify(activePreset.copy))
        }
        return
      }
      setAssets({
        woodfish: savedAssets.woodfish || DEFAULT_ASSETS.woodfish,
        mallet: savedAssets.mallet || DEFAULT_ASSETS.mallet,
      })
      setCustom({ woodfish: Boolean(savedAssets.woodfish), mallet: Boolean(savedAssets.mallet) })
      setActivePresetId(savedAssets.woodfish || savedAssets.mallet ? null : 'woodfish')
    })
  }, [])

  useEffect(() => {
    bridge.setToolbarCollapsed(toolbarCollapsed)
  }, [toolbarCollapsed])

  useEffect(() => {
    let mounted = true
    bridge.getScale().then((savedScale) => {
      if (mounted && Number.isFinite(savedScale)) setWindowScale(savedScale)
    })
    const unsubscribe = bridge.onScaleChanged((nextScale) => {
      if (Number.isFinite(nextScale)) setWindowScale(nextScale)
    })
    return () => {
      mounted = false
      unsubscribe?.()
    }
  }, [])

  useEffect(() => {
    const updateMousePassthrough = (event) => {
      const isInteractive = expanded || Boolean(event.target.closest?.('.pet-toolbar, .compact-toolbar-button, .woodfish-button, .settings-card'))
      const shouldIgnore = !isInteractive
      if (ignoringMouse.current === shouldIgnore) return
      ignoringMouse.current = shouldIgnore
      bridge.setIgnoreMouseEvents(shouldIgnore)
    }
    window.addEventListener('mousemove', updateMousePassthrough)
    bridge.setIgnoreMouseEvents(false)
    return () => {
      window.removeEventListener('mousemove', updateMousePassthrough)
      ignoringMouse.current = false
      bridge.setIgnoreMouseEvents(false)
    }
  }, [expanded])

  useEffect(() => {
    return () => {
      window.clearTimeout(strikeTimer.current)
      window.clearTimeout(patTimer.current)
      window.clearTimeout(summonRecallTimer.current)
      window.clearTimeout(summonReleaseTimer.current)
      window.clearTimeout(dragGesture.current?.timer)
      if (dragGesture.current?.active) bridge.endDrag()
      if (resizeGesture.current) bridge.endResize()
    }
  }, [])

  const toggleSettings = useCallback(async (next) => {
    await bridge.setExpanded(next)
    setExpanded(next)
  }, [])

  const triggerInteraction = useCallback(() => {
    setScore((current) => {
      const next = current + 1
      localStorage.setItem('woodfish-pet-score:v1', String(next))
      return next
    })
    if (soundOn) playKnock()
    setStriking(false)
    window.clearTimeout(strikeTimer.current)
    requestAnimationFrame(() => {
      setStriking(true)
      strikeTimer.current = window.setTimeout(() => setStriking(false), ACTION_DURATIONS[action])
    })
  }, [action, soundOn])

  const triggerSummon = useCallback(() => {
    if (summonLocked.current) return
    summonLocked.current = true
    setSummonPhase('arming')
    setStriking(false)
    window.clearTimeout(strikeTimer.current)
    window.clearTimeout(summonRecallTimer.current)
    window.clearTimeout(summonReleaseTimer.current)

    summonRecallTimer.current = window.setTimeout(() => {
      setSummonPhase('recalling')
      summonRecallTimer.current = window.setTimeout(() => {
        if (creatureQueueRef.current.length === 0) {
          creatureQueueRef.current = createCreatureShuffle(creatureIndexRef.current)
        }
        const [nextIndex, ...remainingQueue] = creatureQueueRef.current
        creatureQueueRef.current = remainingQueue
        creatureIndexRef.current = nextIndex
        setCreatureIndex(nextIndex)
        localStorage.setItem(CREATURE_STORAGE_KEY, CREATURES[nextIndex].id)
        setSummonPhase('releasing')
        setScore((current) => {
          const next = current + 1
          localStorage.setItem('woodfish-pet-score:v1', String(next))
          return next
        })
        if (soundOn) playKnock()
        setStriking(true)

        summonReleaseTimer.current = window.setTimeout(() => {
          setSummonPhase('idle')
          setStriking(false)
          summonLocked.current = false
        }, 360)
      }, 260)
    }, 220)
  }, [soundOn])

  const triggerPat = useCallback(() => {
    if (summonLocked.current) return
    setPatting(false)
    window.clearTimeout(patTimer.current)
    requestAnimationFrame(() => {
      setPatting(true)
      patTimer.current = window.setTimeout(() => setPatting(false), 340)
    })
  }, [])

  const triggerCurrentAction = useCallback(() => {
    if (action === 'summon') triggerPat()
    else triggerInteraction()
  }, [action, triggerInteraction, triggerPat])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (!expanded && (event.code === 'Space' || event.code === 'Enter')) {
        event.preventDefault()
        triggerCurrentAction()
      }
      if (event.code === 'Escape' && expanded) toggleSettings(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [expanded, toggleSettings, triggerCurrentAction])

  const chooseImage = async (kind) => {
    const result = await bridge.chooseImage(kind)
    if (result.ok && result.dataUrl) {
      setAssets((current) => ({ ...current, [kind]: result.dataUrl }))
      setCustom((current) => ({ ...current, [kind]: true }))
      setActivePresetId(null)
      localStorage.removeItem(ACTIVE_PRESET_KEY)
    } else if (result.error) {
      window.alert(result.error)
    }
  }

  const resetImage = async (kind) => {
    await bridge.resetImage(kind)
    setAssets((current) => ({ ...current, [kind]: DEFAULT_ASSETS[kind] }))
    setCustom((current) => ({ ...current, [kind]: false }))
    setActivePresetId(null)
    localStorage.removeItem(ACTIVE_PRESET_KEY)
  }

  const applyPreset = (preset) => {
    window.clearTimeout(summonRecallTimer.current)
    window.clearTimeout(summonReleaseTimer.current)
    window.clearTimeout(patTimer.current)
    summonLocked.current = false
    setSummonPhase('idle')
    setStriking(false)
    setPatting(false)
    const presetTransforms = normalizeTransforms(preset.transforms)
    setAssets(preset.assets)
    setAction(preset.action)
    setActivePresetId(preset.id)
    setCustom({ woodfish: false, mallet: false })
    setTransforms(presetTransforms)
    localStorage.setItem(TRANSFORM_STORAGE_KEY, JSON.stringify(presetTransforms))
    if (preset.copy) {
      setCopy(preset.copy)
      localStorage.setItem(COPY_STORAGE_KEY, JSON.stringify(preset.copy))
    }
    localStorage.setItem(ACTIVE_PRESET_KEY, preset.id)
  }

  const saveCurrentPreset = async (name, presetAction, slot) => {
    try {
      const [woodfish, mallet] = await Promise.all([
        sourceToDataUrl(assets.woodfish),
        sourceToDataUrl(assets.mallet),
      ])
      const result = await bridge.savePreset({ name, action: presetAction, slot, copy, transforms, assets: { woodfish, mallet } })
      if (!result.ok || !result.preset) {
        window.alert(result.error || '保存预设失败')
        return false
      }
      setSavedPresets((current) => [
        ...current.filter((preset) => preset.slot !== result.preset.slot),
        result.preset,
      ].sort((a, b) => a.slot - b.slot))
      applyPreset(result.preset)
      return true
    } catch (error) {
      window.alert(error instanceof Error ? error.message : '保存预设失败')
      return false
    }
  }

  const toggleSound = () => {
    setSoundOn((current) => {
      localStorage.setItem('woodfish-pet-sound:v1', current ? 'off' : 'on')
      return !current
    })
  }

  const resetScore = () => {
    setScore(0)
    localStorage.setItem('woodfish-pet-score:v1', '0')
  }

  const updateCopy = (key, value) => {
    setCopy((current) => {
      const next = { ...current, [key]: value }
      localStorage.setItem(COPY_STORAGE_KEY, JSON.stringify(next))
      return next
    })
  }

  const resetCopy = () => {
    setCopy(DEFAULT_COPY)
    localStorage.setItem(COPY_STORAGE_KEY, JSON.stringify(DEFAULT_COPY))
  }

  const updateImageTransform = (kind, key, value) => {
    setTransforms((current) => {
      const next = normalizeTransforms({
        ...current,
        [kind]: { ...current[kind], [key]: value },
      })
      localStorage.setItem(TRANSFORM_STORAGE_KEY, JSON.stringify(next))
      return next
    })
    setActivePresetId(null)
    localStorage.removeItem(ACTIVE_PRESET_KEY)
  }

  const resetImageTransform = (kind) => {
    setTransforms((current) => {
      const next = { ...current, [kind]: { ...DEFAULT_IMAGE_TRANSFORM } }
      localStorage.setItem(TRANSFORM_STORAGE_KEY, JSON.stringify(next))
      return next
    })
    setActivePresetId(null)
    localStorage.removeItem(ACTIVE_PRESET_KEY)
  }

  const toggleToolbar = () => {
    const next = !toolbarCollapsed
    localStorage.setItem(TOOLBAR_STORAGE_KEY, String(next))
    setToolbarCollapsed(next)
    ignoringMouse.current = next
    bridge.setIgnoreMouseEvents(next)
  }

  const updateScale = (nextScale) => {
    const clamped = Math.min(Math.max(nextScale, MIN_SCALE), MAX_SCALE)
    setWindowScale(clamped)
    bridge.setScale(clamped).then((appliedScale) => {
      if (Number.isFinite(appliedScale)) setWindowScale(appliedScale)
    })
  }

  const startPetDrag = (event) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const startPoint = pointerScreenPoint(event)
    const session = {
      pointerId: event.pointerId,
      startPoint,
      lastPoint: startPoint,
      active: false,
      timer: null,
    }
    session.timer = window.setTimeout(() => {
      if (dragGesture.current !== session) return
      session.active = true
      suppressClick.current = true
      setDragging(true)
      bridge.startDrag(session.startPoint)
      bridge.moveDrag(session.lastPoint)
    }, 180)
    dragGesture.current = session
  }

  const movePetDrag = (event) => {
    const session = dragGesture.current
    if (!session || session.pointerId !== event.pointerId) return
    session.lastPoint = pointerScreenPoint(event)
    if (session.active) bridge.moveDrag(session.lastPoint)
  }

  const endPetDrag = (event) => {
    const session = dragGesture.current
    if (!session || session.pointerId !== event.pointerId) return
    window.clearTimeout(session.timer)
    if (session.active) {
      bridge.endDrag()
      window.setTimeout(() => {
        suppressClick.current = false
      }, 0)
    }
    dragGesture.current = null
    setDragging(false)
  }

  const handlePetClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    triggerCurrentAction()
  }

  const handlePetContextMenu = (event) => {
    if (action !== 'summon') return
    event.preventDefault()
    if (suppressClick.current) return
    setPatting(false)
    window.clearTimeout(patTimer.current)
    triggerSummon()
  }

  const startWindowResize = (event) => {
    if (event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    resizeGesture.current = { pointerId: event.pointerId }
    setResizing(true)
    bridge.startResize(pointerScreenPoint(event))
  }

  const moveWindowResize = (event) => {
    if (resizeGesture.current?.pointerId !== event.pointerId) return
    bridge.moveResize(pointerScreenPoint(event))
  }

  const endWindowResize = (event) => {
    if (resizeGesture.current?.pointerId !== event.pointerId) return
    bridge.endResize()
    resizeGesture.current = null
    setResizing(false)
  }

  const currentCreature = CREATURES[creatureIndex]
  const visibleWoodfish = action === 'summon' ? currentCreature.src : assets.woodfish
  const petAriaLabel = action === 'summon'
    ? `左键拍拍${currentCreature.name}；右键收回并随机召唤新的伙伴；长按可拖动桌宠`
    : ACTION_ARIA_LABELS[action]

  return (
    <main className={`desktop-pet ${expanded ? 'is-expanded' : ''} ${toolbarCollapsed ? 'is-toolbar-collapsed' : ''}`}>
      {expanded ? (
        <SettingsPanel
          activePresetId={activePresetId}
          assets={assets}
          custom={custom}
          copy={copy}
          currentAction={action}
          savedPresets={savedPresets}
          scale={windowScale}
          soundOn={soundOn}
          transforms={transforms}
          onApplyPreset={applyPreset}
          onSavePreset={saveCurrentPreset}
          onScaleChange={updateScale}
          onToggleSound={toggleSound}
          onChoose={chooseImage}
          onReset={resetImage}
          onResetScore={resetScore}
          onCopyChange={updateCopy}
          onCopyReset={resetCopy}
          onTransformChange={updateImageTransform}
          onTransformReset={resetImageTransform}
          onClose={() => toggleSettings(false)}
        />
      ) : null}

      <section
        className="pet-stage"
        style={{
          '--pet-scale': windowScale,
          width: `${312 * windowScale}px`,
          height: `${(toolbarCollapsed ? PET_COLLAPSED_HEIGHT : PET_HEIGHT) * windowScale}px`,
        }}
        aria-label="敲敲木鱼桌宠"
      >
        <div className="pet-stage-inner">
          {toolbarCollapsed ? (
            <button type="button" className="compact-toolbar-button" onClick={toggleToolbar} aria-label="展开顶栏" title="展开顶栏">
              <span /><span /><span />
            </button>
          ) : (
            <div className="pet-toolbar drag-region" title="按住工具条空白处拖动桌宠">
              <div className="toolbar-main drag-region">
                <button type="button" className="drag-handle no-drag" onClick={toggleToolbar} aria-label="收起顶栏" title="收起顶栏">
                  <span /><span /><span />
                </button>
                <div className="score-pill" aria-live="polite">
                  <span className="score-spark">✦</span>
                  <span className="score-label">{copy.scoreLabel}</span>
                  <strong>{score.toLocaleString('zh-CN')}</strong>
                </div>
                <button
                  type="button"
                  className={`settings-button ${expanded ? 'active' : ''}`}
                  onClick={() => toggleSettings(!expanded)}
                  aria-label={expanded ? '收起设置' : '打开设置'}
                >
                  <GearIcon />
                </button>
                <button
                  type="button"
                  className={`resize-handle ${resizing ? 'is-resizing' : ''}`}
                  onPointerDown={startWindowResize}
                  onPointerMove={moveWindowResize}
                  onPointerUp={endWindowResize}
                  onPointerCancel={endWindowResize}
                  aria-label="拖动调整桌宠大小"
                  title="拖动调整大小"
                >
                  <ResizeIcon />
                </button>
              </div>
              <span className="toolbar-hint">{copy.tapHint}</span>
            </div>
          )}

          <button
            type="button"
            className={`woodfish-button action-${action} ${striking ? 'is-acting' : ''} ${patting ? 'is-patting' : ''} ${dragging ? 'is-dragging' : ''} ${action === 'summon' ? `summon-${summonPhase}` : ''}`}
            onClick={handlePetClick}
            onContextMenu={handlePetContextMenu}
            onPointerDown={startPetDrag}
            onPointerMove={movePetDrag}
            onPointerUp={endPetDrag}
            onPointerCancel={endPetDrag}
            aria-label={petAriaLabel}
            data-creature={action === 'summon' ? currentCreature.id : undefined}
            data-summon-phase={action === 'summon' ? summonPhase : undefined}
          >
            <span className="blessing">{copy.blessingText}</span>
            <span className="asset-transform mallet-transform" style={imageTransformStyle(transforms.mallet)}>
              <img className="mallet" src={assets.mallet} alt="" draggable="false" />
            </span>
            <span className="asset-transform woodfish-transform" style={imageTransformStyle(transforms.woodfish)}>
              <img className="woodfish" src={visibleWoodfish} alt={action === 'summon' ? currentCreature.name : '桌宠主体'} draggable="false" />
            </span>
          </button>
        </div>
      </section>
    </main>
  )
}

export default App
