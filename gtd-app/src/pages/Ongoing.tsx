import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronUp, Gauge, Plus } from 'lucide-react';
import { useTrackerStore, type Tracker, type TrackerInput } from '../store/trackerStore';
import { useGTDStore } from '../store/gtdStore';
import { useToday } from '../hooks/useNow';
import { TrackerCard, TrackerEditorSheet } from '../components/Ongoing';
import { convertNextActionToTracker, needsNudge, pace } from '../lib/trackers';

export default function Ongoing() {
  const today = useToday();
  const { trackers, addTracker, updateTracker, setProgress } = useTrackerStore();
  const gtdItems = useGTDStore((s) => s.items);
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<Tracker | null>(null);
  const [showFinished, setShowFinished] = useState(false);

  // Deep links: ?new=1 (Guide, Dashboard), ?from=<next action id> (re-file a Next Action)
  const fromId = params.get('from');
  const fromItem = fromId ? gtdItems.find((g) => g.id === fromId) : undefined;
  const creating = params.get('new') === '1' || Boolean(fromItem);
  const closeCreate = () => {
    const next = new URLSearchParams(params);
    next.delete('new');
    next.delete('from');
    setParams(next, { replace: true });
  };

  const active = trackers
    .filter((t) => !t.completedAt)
    .sort((a, b) => Number(needsNudge(b, today)) - Number(needsNudge(a, today)) || pace(b, today).pct - pace(a, today).pct);
  const finished = trackers.filter((t) => t.completedAt).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));

  function create(input: TrackerInput) {
    if (fromItem) convertNextActionToTracker(fromItem.id, input, today);
    else addTracker(input, today);
  }

  function saveEdit(t: Tracker, input: TrackerInput) {
    const { current, ...rest } = input;
    updateTracker(t.id, { ...rest, targetDate: input.targetDate });
    if (current !== t.current) setProgress(t.id, current, today);
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-2">
        <div className="w-10 h-10 rounded-xl bg-teal-100 flex items-center justify-center">
          <Gauge size={20} className="text-teal-600" />
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">Ongoing</h1>
          <p className="text-sm text-gray-500">Books, courses and other long hauls</p>
        </div>
        <button className="btn-primary py-2 px-3" onClick={() => setParams({ new: '1' }, { replace: true })}>
          <Plus size={16} /> New
        </button>
      </div>
      <p className="text-xs text-gray-500 mb-6">
        Not a one-off Next Action, not a multi-step Project — you just keep chipping away. Add a session to today's list
        and ticking it off logs your progress.
      </p>

      {active.length === 0 ? (
        <div className="text-center py-14 card">
          <p className="text-4xl mb-3">🎧 🎓 📖</p>
          <p className="text-gray-700 font-medium">Nothing ongoing yet</p>
          <p className="text-gray-400 text-sm mt-1 px-6">An audiobook, an online course, a long read — anything you finish a bit at a time.</p>
          <button className="btn-primary mt-4" onClick={() => setParams({ new: '1' }, { replace: true })}>
            <Plus size={16} /> Track something
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {active.map((t) => (
            <TrackerCard key={t.id} t={t} onEdit={() => setEditing(t)} />
          ))}
        </div>
      )}

      {finished.length > 0 && (
        <div className="mt-8">
          <button className="flex items-center gap-1 text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2" onClick={() => setShowFinished((v) => !v)}>
            Finished ({finished.length}) {showFinished ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {showFinished && (
            <div className="space-y-3">
              {finished.map((t) => (
                <TrackerCard key={t.id} t={t} onEdit={() => setEditing(t)} />
              ))}
            </div>
          )}
        </div>
      )}

      {creating && <TrackerEditorSheet initialTitle={fromItem?.title} onSave={create} onClose={closeCreate} />}
      {editing && <TrackerEditorSheet tracker={editing} onSave={(input) => saveEdit(editing, input)} onClose={() => setEditing(null)} />}
    </div>
  );
}
