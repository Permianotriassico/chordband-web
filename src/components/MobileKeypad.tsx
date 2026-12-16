import type { ReactNode } from 'react';
import { useAppStore } from '../store/useAppStore';
import { Icon } from './Icon';

interface KeySpec {
  token: string;
  label: ReactNode;
  className?: string;
  aria?: string;
}

function KeyButton({ spec, onPress }: { spec: KeySpec; onPress: (token: string) => void }) {
  return (
    <button
      type="button"
      className={`keypad-key ${spec.className ?? ''}`}
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => onPress(spec.token)}
      aria-label={spec.aria ?? spec.token}
      title={spec.aria ?? spec.token}
    >
      {spec.label}
    </button>
  );
}

function pushCountOf(draft: string): number {
  const m = /^(\^{0,2})/.exec(draft.trim());
  return m ? m[1].length : 0;
}

export function MobileKeypad() {
  const editing = useAppStore((s) => s.editing);
  const draft = useAppStore((s) => s.draft);
  const selected = useAppStore((s) => s.selected);
  const keypadOpen = useAppStore((s) => s.keypadOpen);
  if (!keypadOpen) return null;

  const push = pushCountOf(draft);

  const press = (token: string) => {
    const st = useAppStore.getState();
    if (token === '__next') {
      st.nextSlot();
      return;
    }
    if (token === '__barline') {
      const barIndex = st.selected?.bar ?? 0;
      st.cycleBarline(barIndex);
      const bar = useAppStore.getState().score.bars[barIndex];
      const label = bar?.barline === 'double' ? '双小节线 ‖' : bar?.barline === 'final' ? '终止线 ‖!' : '单小节线 |';
      st.notify(`第 ${barIndex + 1} 小节：${label}`, 'success');
      return;
    }
    if (token === '__bar') {
      if (st.editing) st.finishEdit();
      const after = useAppStore.getState();
      const barIndex = after.selected?.bar ?? 0;
      useAppStore.setState({ modal: 'bar', editing: false, draft: '', selected: { bar: barIndex, slot: 0 } });
      return;
    }
    st.keypadToken(token);
  };

  const pressPush = (n: 1 | 2) => {
    const st = useAppStore.getState();
    if (!st.editing) st.keypadToken('');
    const s = useAppStore.getState();
    const raw = s.draft.trim();
    const m = /^(\^{0,2})([\s\S]*)$/.exec(raw);
    const cur = m ? m[1].length : 0;
    const rest = m ? m[2] : raw;
    const next = cur === n ? 0 : n;
    useAppStore.setState({ draft: `${'^'.repeat(next)}${rest}`, editing: true });
  };

  const roots: KeySpec[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'].map((r) => ({
    token: r,
    label: r,
    className: 'is-root',
    aria: `根音 ${r}`,
  }));
  roots.push({ token: 'b', label: '♭', className: 'is-root', aria: '降号 ♭ / b' });
  roots.push({ token: '#', label: '♯', className: 'is-root', aria: '升号 ♯ / #' });

  const row2: KeySpec[] = [
    { token: 'm', label: 'm', aria: '小三和弦 m' },
    { token: '7', label: '7', aria: '属七 7' },
    { token: 'maj7', label: 'maj7', aria: '大七 maj7' },
    { token: 'm7', label: 'm7', aria: '小七 m7' },
    { token: 'sus4', label: 'sus4', aria: '挂四 sus4' },
    { token: 'dim', label: 'dim', aria: '减和弦 dim' },
    { token: 'ø', label: 'ø', aria: '半减七 ø' },
    { token: '/', label: '/', className: 'is-accent', aria: '斜杠低音 /' },
    { token: '9', label: '9', aria: '九和弦 9' },
    { token: '6', label: '6', aria: '六和弦 6' },
  ];

  const row3: KeySpec[] = [
    { token: '__push1', label: '^', className: `is-accent ${push === 1 ? 'is-primary' : ''}`, aria: '1/8 抢拍 ^' },
    { token: '__push2', label: '^^', className: `is-accent ${push === 2 ? 'is-primary' : ''}`, aria: '1/16 抢拍 ^^' },
    { token: '.', label: '.', className: 'is-accent', aria: '休止 . (Rest)' },
    { token: '..', label: '..', className: 'is-accent', aria: '短促齐奏 .. (Shot)' },
    { token: '...', label: '...', className: 'is-accent', aria: '长音保持 ... (Hold)' },
    { token: '%', label: '%', className: 'is-accent', aria: '重复上一小节 %' },
    { token: 'N.C.', label: 'N.C.', className: 'is-wide', aria: '无和弦 N.C.' },
    { token: '⌫', label: '⌫', className: 'is-wide', aria: '退格' },
    { token: '__next', label: '下一步', className: 'is-primary is-wide', aria: '完成当前格并跳到下一拍' },
  ];

  const row4: KeySpec[] = [
    { token: 'maj9', label: 'maj9', aria: '大九 maj9' },
    { token: 'm9', label: 'm9', aria: '小九 m9' },
    { token: '13', label: '13', aria: '十三 13' },
    { token: 'add9', label: 'add9', aria: '加九 add9' },
    { token: 'sus2', label: 'sus2', aria: '挂二 sus2' },
    { token: 'm7b5', label: 'm7b5', aria: '半减七 m7b5' },
    { token: '__barline', label: '小节线 ‖', className: 'is-accent is-wide', aria: '切换本小节小节线（单线/双线/终止线）' },
    { token: '__bar', label: '小节设置', className: 'is-wide', aria: '打开小节设置（拍号/反复/房子/段落）' },
  ];

  return (
    <section className="keypad glass-panel lg:hidden" aria-label="触控和弦键盘" data-testid="mobile-keypad">
      <div className="mb-1.5 flex items-center gap-2 px-0.5">
        <Icon name="keyboard" size={13} className="text-accent" />
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">和弦键盘</span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-faint">
          {editing && selected ? (
            <>
              第 {selected.bar + 1} 小节 · 第 {selected.slot + 1} 拍：
              <span className="ml-1 font-mono font-bold text-accent">{draft || '（空）'}</span>
            </>
          ) : (
            '先点一个拍位格子，再用下方按键组和弦；「下一步」提交并跳到下一拍'
          )}
        </span>
        <button
          type="button"
          className="btn btn-ghost h-6 w-6 flex-none rounded-md px-0"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => useAppStore.getState().toggleKeypad()}
          title="收起键盘"
          aria-label="收起触控和弦键盘"
        >
          <Icon name="chevronDown" size={14} />
        </button>
      </div>

      <div className="grid grid-cols-9 gap-[3px]">
        {roots.map((k) => (
          <KeyButton key={k.token} spec={k} onPress={press} />
        ))}
      </div>
      <div className="mt-[3px] grid grid-cols-10 gap-[3px]">
        {row2.map((k) => (
          <KeyButton key={k.token} spec={k} onPress={press} />
        ))}
      </div>
      <div className="mt-[3px] grid grid-cols-9 gap-[3px]">
        {row3.map((k) => (
          <KeyButton
            key={k.token}
            spec={k}
            onPress={(t) => {
              if (t === '__push1') pressPush(1);
              else if (t === '__push2') pressPush(2);
              else press(t);
            }}
          />
        ))}
      </div>
      <div className="mt-[3px] grid grid-cols-8 gap-[3px]">
        {row4.map((k) => (
          <KeyButton key={k.token} spec={k} onPress={press} />
        ))}
      </div>
    </section>
  );
}
