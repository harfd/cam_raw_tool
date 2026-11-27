import { useCallback, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeftRight, Maximize2, X } from 'lucide-react';
import './compare.css';

type Props = {
  before: string;
  after: string;
  beforeLabel: string;
  afterLabel: string;
  beforeAlt: string;
  afterAlt: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
};

const clamp = (value: number) => Math.max(0, Math.min(100, value));

/** Left half reveals the original, right half reveals the current effect. */
function ComparisonSurface({ before, after, beforeLabel, afterLabel, beforeAlt, afterAlt, value, onChange, disabled = false }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const position = useCallback((clientX: number) => {
    const element = container.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (!rect.width) return;
    onChange(clamp(((clientX - rect.left) / rect.width) * 100));
  }, [onChange]);

  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0) return;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    // Grabbing the handle should not make the line jump under the cursor.
    if (!(event.target as HTMLElement).closest('.split-handle')) position(event.clientX);
  }

  function move(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragging.current) position(event.clientX);
  }

  function up(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function key(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const step = event.shiftKey ? 10 : 2;
    let next = value;
    switch (event.key) {
      case 'ArrowLeft': case 'ArrowDown': next = value - step; break;
      case 'ArrowRight': case 'ArrowUp': next = value + step; break;
      case 'Home': next = 0; break;
      case 'End': next = 100; break;
      default: return;
    }
    event.preventDefault();
    onChange(clamp(next));
  }

  const percent = Math.round(value);
  return <div ref={container} className="compare" title="拖动分割线对比原片与效果；双击复位"
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
    onDoubleClick={() => { if (!disabled) onChange(50); }}>
    <img src={after} alt={afterAlt} draggable={false}/>
    <div className="before-layer" style={{ clipPath: `inset(0 ${100 - value}% 0 0)` }}>
      <img src={before} alt={beforeAlt} draggable={false}/>
    </div>
    {value > 0 && <span className="image-tag before-tag">{beforeLabel}</span>}
    {value < 100 && <span className="image-tag after-tag">{afterLabel}</span>}
    <div className="split-line" style={{ left: `${value}%` }}>
      <div className="split-handle" role="slider" tabIndex={disabled ? -1 : 0}
        aria-label="前后对比分割线" aria-orientation="horizontal"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
        aria-valuetext={`左侧原片 ${percent}%，右侧效果图 ${100 - percent}%`}
        aria-disabled={disabled || undefined} onKeyDown={key}>
        <ArrowLeftRight size={14} aria-hidden="true"/>
      </div>
      <output className="split-value" aria-hidden="true">{percent}%</output>
    </div>
  </div>;
}

export function CompareView(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const positions = [
    { label: props.beforeLabel, value: 100, active: props.value === 100 },
    { label: '分屏对比', value: 50, active: props.value > 0 && props.value < 100 },
    { label: props.afterLabel, value: 0, active: props.value === 0 },
  ];

  return <>
    <ComparisonSurface {...props}/>
    <button className="compare-expand" aria-label="放大预览" title="放大预览" onClick={() => {
      dialog.current?.showModal();
      setExpanded(true);
    }}><Maximize2 size={16}/></button>
    <dialog ref={dialog} className="compare-dialog" aria-label="放大预览" onClose={() => setExpanded(false)}>
      <div className="compare-dialog-bar">
        <strong>放大预览</strong>
        <div className="compare-positions" role="group" aria-label="预览方式">
          {positions.map(position => <button key={position.value} aria-pressed={position.active}
            disabled={props.disabled} onClick={() => props.onChange(position.value)}>{position.label}</button>)}
        </div>
        <button className="compare-close" aria-label="关闭放大预览" title="关闭（Esc）" onClick={() => dialog.current?.close()}><X size={19}/></button>
      </div>
      {expanded && <div className="compare-dialog-stage"><ComparisonSurface {...props}/></div>}
    </dialog>
  </>;
}
