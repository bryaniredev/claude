import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FolderKanban } from 'lucide-react';
import BottomSheet from './BottomSheet';
import { useGTDStore } from '../store/gtdStore';
import { convertToProject } from '../lib/tasks';
import type { GTDItem } from '../types';

export default function ConvertToProjectSheet({ item, onClose, onDone }: { item: GTDItem; onClose: () => void; onDone?: (projectTitle: string) => void }) {
  const allProjects = useGTDStore((s) => s.projects);
  const projects = allProjects.filter((p) => p.status === 'active');
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [title, setTitle] = useState(item.title);
  const [outcome, setOutcome] = useState('');
  const [existingId, setExistingId] = useState(projects[0]?.id ?? '');
  const [nextStep, setNextStep] = useState('');

  const valid = nextStep.trim() && (mode === 'new' ? title.trim() : existingId);

  function save() {
    if (!valid) return;
    convertToProject(item.id, mode === 'new' ? { title, outcome, nextStep } : { projectId: existingId, nextStep });
    onDone?.(mode === 'new' ? title.trim() : projects.find((p) => p.id === existingId)?.title ?? '');
    onClose();
  }

  return (
    <BottomSheet
      eyebrow="This is really a project"
      title={<span className="flex items-center gap-2"><FolderKanban size={18} className="text-purple-600" /> Turn into a project</span>}
      onClose={onClose}
      footer={
        <button className="btn-primary w-full justify-center py-3" disabled={!valid} onClick={save}>
          {mode === 'new' ? 'Create project' : 'Move into project'}
        </button>
      }
    >
      <p className="text-sm text-gray-500 mb-4">
        If it takes more than one step, it's a project. Name the outcome, then write the very next physical action — that
        replaces “{item.title}” on your list{mode === 'new' ? ', so it keeps its spot today and in your weekly top 3' : ''}. Add the
        rest of the steps on the Projects page.
      </p>

      <Link
        to={`/ongoing?from=${item.id}`}
        onClick={onClose}
        className="flex items-center gap-2 mb-4 p-3 rounded-xl bg-teal-50 text-teal-800 text-xs"
      >
        <span className="text-base" aria-hidden>🎧</span>
        <span className="flex-1">
          <b>Not really a project?</b> An audiobook, course or long read you chip away at — track it as Ongoing instead.
        </span>
        <span className="font-semibold whitespace-nowrap">Ongoing →</span>
      </Link>

      {projects.length > 0 && (
        <div className="flex p-0.5 bg-gray-100 rounded-lg mb-4">
          {(['new', 'existing'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`flex-1 h-9 rounded-md text-xs font-semibold ${mode === m ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}`}
            >
              {m === 'new' ? 'New project' : 'Part of an existing project'}
            </button>
          ))}
        </div>
      )}

      {mode === 'new' ? (
        <>
          <label className="block text-sm font-semibold text-gray-800 mb-1">Project name</label>
          <input className="input mb-3" value={title} onChange={(e) => setTitle(e.target.value)} />
          <label className="block text-sm font-semibold text-gray-800 mb-1">
            What does done look like? <span className="font-normal text-gray-400">(optional)</span>
          </label>
          <input
            className="input mb-3"
            value={outcome}
            placeholder="e.g. New site live and announced"
            onChange={(e) => setOutcome(e.target.value)}
          />
        </>
      ) : (
        <>
          <label className="block text-sm font-semibold text-gray-800 mb-1">Project</label>
          <select className="input mb-3" value={existingId} onChange={(e) => setExistingId(e.target.value)}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <p className="text-xs text-gray-500 -mt-1 mb-3">
            It's added as that project's last step — it shows in Next Actions once the steps before it are done. Reorder the
            steps on the Projects page.
          </p>
        </>
      )}

      <label className="block text-sm font-semibold text-gray-800 mb-1">{mode === 'new' ? 'Very next action' : 'This step is'}</label>
      <input
        className="input"
        value={nextStep}
        autoFocus
        placeholder="e.g. Email Sam for the logo files"
        onChange={(e) => setNextStep(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
      <p className="text-xs text-gray-400 mt-1.5">Something you could do in one sitting, starting with a verb.</p>
    </BottomSheet>
  );
}
