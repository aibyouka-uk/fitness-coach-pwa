import { useRef, useState } from 'react';
import { Camera, Images } from 'lucide-react';
import { Button } from './ui';
import { limitSelection } from '../lib/image';

/**
 * Camera button (capture=environment, single) + separate gallery button (multiple).
 * MIUI ignores "multiple" when capture is set, so the two inputs are kept separate.
 */
export function PhotoPicker({ max, onPick, camera = true, label = 'photos', disabled }: { max: number; onPick: (files: File[], dropped: number) => void; camera?: boolean; label?: string; disabled?: boolean }) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const handle = (list: FileList | null, input: HTMLInputElement | null) => {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith('image/') || f.type === '');
    if (input) input.value = '';
    if (files.length === 0) return;
    const { kept, dropped } = limitSelection(files, max);
    setNote(dropped > 0 ? 'Only the first ' + max + ' ' + label + ' were kept.' : '');
    onPick(kept, dropped);
  };
  return (
    <div className="space-y-1">
      <div className={camera ? 'grid grid-cols-2 gap-[10px]' : 'grid gap-[10px]'}>
        {camera && (
          <>
            <Button icon={<Camera size={18} aria-hidden="true" />} disabled={disabled} onClick={() => cam.current?.click()}>
              Take photo
            </Button>
            <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden="true" tabIndex={-1} onChange={(e) => handle(e.target.files, e.currentTarget)} />
          </>
        )}
        <Button icon={<Images size={18} aria-hidden="true" />} disabled={disabled} onClick={() => gal.current?.click()}>
          {'Gallery (up to ' + max + ')'}
        </Button>
        <input ref={gal} type="file" accept="image/*" multiple={max > 1} className="hidden" aria-hidden="true" tabIndex={-1} onChange={(e) => handle(e.target.files, e.currentTarget)} />
      </div>
      {note && <p className="text-xs text-warn">{note}</p>}
    </div>
  );
}

export default PhotoPicker;
