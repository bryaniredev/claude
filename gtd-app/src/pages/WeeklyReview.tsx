import { useState } from 'react';
import {
  CheckSquare,
  Check,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  Inbox,
  Zap,
  FolderKanban,
  Clock,
  Star,
  CalendarDays,
  TrendingUp,
  Mountain,
  Target,
  Gauge,
} from 'lucide-react';
import { useGTDStore } from '../store/gtdStore';
import { format, formatDistanceToNow } from 'date-fns';
import { Link, useSearchParams } from 'react-router-dom';
import { useWeekStore, type WeekDraft } from '../store/weekStore';
import { LastWeekSummary, WeeklyPlanEditor } from '../components/WeeklyFocus';
import { OngoingQuickUpdate } from '../components/Ongoing';
import { useWeek, useWeekDraftStart } from '../hooks/useWeek';

const STEPS = [
  {
    id: 'collect',
    title: 'Get Clear',
    icon: Inbox,
    items: [
      'Collect all loose papers, notes, and receipts',
      'Clear your head — capture any lingering thoughts to the Inbox',
      'Empty your email inbox by capturing anything actionable',
    ],
  },
  {
    id: 'process-inbox',
    title: 'Empty the Inbox',
    icon: CheckSquare,
    items: [
      'Process every item in your Inbox',
      'Ask: is it actionable? What\'s the next step?',
      'Goal: get Inbox to zero',
    ],
  },
  {
    id: 'review-calendar',
    title: 'Review Calendar',
    icon: CalendarDays,
    items: [
      'Review past calendar for any loose ends or follow-ups',
      'Review upcoming calendar — any prep needed?',
      'Make sure all date-specific actions are captured',
    ],
  },
  {
    id: 'review-next-actions',
    title: 'Review Next Actions',
    icon: Zap,
    link: { to: '/next-actions?view=board', label: 'Open the board' },
    items: [
      'Review each Next Action — is it still relevant?',
      'Mark anything completed',
      'Anything that needs more than one step? Open it and tap “It\'s really a project”',
      'Add any new next actions you\'ve thought of',
      'Sort the board: move anything you could start right now into Ready',
    ],
  },
  {
    id: 'review-projects',
    title: 'Review Projects',
    icon: FolderKanban,
    items: [
      'Ensure each project has at least one Next Action',
      'Are there stalled projects? What\'s blocking them?',
      'Complete or archive finished projects',
    ],
  },
  {
    // Rendered with quick "where are you now?" inputs for each tracker.
    id: 'review-ongoing',
    title: 'Update Ongoing',
    icon: Gauge,
    link: { to: '/ongoing', label: 'Open Ongoing' },
    items: [] as string[],
  },
  {
    id: 'review-waiting',
    title: 'Review Waiting For',
    icon: Clock,
    items: [
      'Check each Waiting For item — any needed follow-ups?',
      'How long have you been waiting? Should you follow up?',
    ],
  },
  {
    id: 'review-someday',
    title: 'Review Someday / Maybe',
    icon: Star,
    items: [
      'Review your Someday / Maybe list',
      'Is anything ready to become an active project or next action?',
      'Remove anything you no longer care about',
    ],
  },
  {
    id: 'review-progress',
    title: 'Review Wins & Habits',
    icon: TrendingUp,
    link: { to: '/progress', label: 'Open Progress' },
    items: [
      'Look at your done list for the week — notice what you achieved',
      'Check stuck priorities: break them down, delegate, or drop them',
      'Which habits slipped? Restart one with a smaller version',
      'Look at "Why you get stuck" — add an if-then plan for your top reason',
    ],
  },
  {
    id: 'review-horizons',
    title: 'Review Goals & Horizons',
    icon: Mountain,
    link: { to: '/goals', label: 'Open Goals' },
    items: [
      'Does each active goal have at least one active project?',
      'Are any areas of your life being neglected?',
      'Is anything ready to be marked achieved — or let go?',
    ],
  },
  {
    id: 'reflect',
    title: 'Get Creative',
    icon: CheckSquare,
    items: [
      'Are there new projects you\'d like to capture?',
      'Any wild ideas worth noting down?',
      'What would make the next week great?',
    ],
  },
  {
    // Rendered with the weekly focus editor instead of checkboxes.
    id: 'plan-week',
    title: "Set Next Week's Focus",
    icon: Target,
    items: [] as string[],
  },
];

export default function WeeklyReview() {
  const { weeklyReviews, addWeeklyReview, getLastReview, items, projects } = useGTDStore();
  const lastReview = getLastReview();

  const [params] = useSearchParams();
  const [started, setStarted] = useState(params.get('start') === '1');
  const [currentStep, setCurrentStep] = useState(0);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState('');
  const [finished, setFinished] = useState(false);

  // Next week's goal + top 3. A review late in a running week starts a new 7-day week;
  // one early in the week just refines the current plan.
  const week = useWeek();
  const savePlan = useWeekStore((s) => s.savePlan);
  const weekStart = useWeekDraftStart(week.status !== 'active' || week.daysLeft <= 3);
  const [weekDraft, setWeekDraft] = useState<WeekDraft | null>(null);
  const draft = weekDraft ?? weekStart.draft;
  const [savedGoal, setSavedGoal] = useState<string | null>(null);

  const inboxCount = items.filter((i) => i.status === 'inbox').length;
  const nextActionsCount = items.filter((i) => i.status === 'next-action').length;
  const projectsCount = projects.filter((p) => p.status === 'active').length;
  const waitingCount = items.filter((i) => i.status === 'waiting-for').length;

  function toggleCheck(key: string) {
    setChecked((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function handleFinish() {
    addWeeklyReview(notes);
    if (draft.goal.trim() || draft.topTaskIds.length) {
      savePlan(week.today, draft, { fresh: weekStart.creating });
      setSavedGoal(draft.goal.trim());
    }
    setFinished(true);
  }

  function handleReset() {
    setStarted(false);
    setCurrentStep(0);
    setChecked({});
    setNotes('');
    setFinished(false);
    setWeekDraft(null);
    setSavedGoal(null);
  }

  const step = STEPS[currentStep];
  const StepIcon = step?.icon;

  if (finished) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="text-center py-12">
          <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-6">
            <Check size={40} className="text-green-600" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Review Complete!</h1>
          <p className="text-gray-500">
            Excellent work. Your GTD system is up to date and trusted.
          </p>
          <p className="text-sm text-gray-400 mt-2">
            Completed {format(new Date(), 'EEEE, MMMM d, yyyy')}
          </p>
          {savedGoal !== null && (
            <p className="mt-4 inline-flex items-center gap-1.5 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              <Target size={15} /> Next week: {savedGoal ? `“${savedGoal}”` : 'top tasks set'}
            </p>
          )}
          <div className="flex gap-3 justify-center mt-8">
            <Link to="/" className="btn-primary">
              Back to Dashboard
            </Link>
            <button className="btn-secondary" onClick={handleReset}>
              <RotateCcw size={16} /> Do another review
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!started) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center">
            <CheckSquare size={20} className="text-indigo-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Weekly Review</h1>
            <p className="text-sm text-gray-500">David Allen's "critical factor for success"</p>
          </div>
        </div>

        {/* Last review */}
        {lastReview ? (
          <div className="card p-4 mb-6">
            <p className="text-sm font-medium text-gray-700">Last review</p>
            <p className="text-gray-500 text-sm mt-1">
              {format(new Date(lastReview.completedAt), 'EEEE, MMMM d, yyyy')} —{' '}
              {formatDistanceToNow(new Date(lastReview.completedAt), { addSuffix: true })}
            </p>
            {lastReview.notes && (
              <p className="text-xs text-gray-400 mt-2 italic">"{lastReview.notes}"</p>
            )}
          </div>
        ) : (
          <div className="card p-4 mb-6 bg-blue-50 border-blue-200">
            <p className="text-sm font-semibold text-blue-700">No reviews yet</p>
            <p className="text-xs text-blue-600 mt-1">
              This is your first Weekly Review. It's the cornerstone of a working GTD system.
            </p>
          </div>
        )}

        {/* Current system status */}
        <div className="card p-4 mb-6">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
            System Status
          </p>
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Inbox', count: inboxCount, urgent: inboxCount > 0, to: '/inbox' },
              { label: 'Next Actions', count: nextActionsCount, to: '/next-actions' },
              { label: 'Projects', count: projectsCount, to: '/projects' },
              { label: 'Waiting For', count: waitingCount, to: '/waiting-for' },
            ].map(({ label, count, urgent, to }) => (
              <Link
                key={label}
                to={to}
                className={`rounded-lg p-3 border text-sm ${
                  urgent ? 'bg-blue-50 border-blue-200' : 'bg-gray-50 border-gray-200'
                }`}
              >
                <p className={`font-bold text-xl ${urgent ? 'text-blue-600' : 'text-gray-900'}`}>
                  {count}
                </p>
                <p className="text-gray-500 text-xs mt-0.5">{label}</p>
              </Link>
            ))}
          </div>
        </div>

        {/* Start */}
        <div className="card p-6 text-center">
          <h2 className="font-bold text-gray-900 mb-2">Ready to review?</h2>
          <p className="text-sm text-gray-500 mb-5">
            Set aside 20-30 minutes, find a quiet space, and work through each step. A thorough
            weekly review is what makes GTD work.
          </p>
          <button className="btn-primary text-base py-3 px-8 w-full justify-center" onClick={() => setStarted(true)}>
            Start Weekly Review <ChevronRight size={18} />
          </button>
        </div>

        {/* Review history */}
        {weeklyReviews.length > 1 && (
          <div className="mt-6">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
              Review History
            </p>
            <div className="space-y-1">
              {[...weeklyReviews]
                .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
                .slice(0, 5)
                .map((r) => (
                  <div key={r.id} className="flex items-center gap-3 text-sm text-gray-600 py-1.5">
                    <Check size={14} className="text-green-500 shrink-0" />
                    {format(new Date(r.completedAt), 'MMMM d, yyyy')}
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      {/* Progress */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
            Step {currentStep + 1} of {STEPS.length}
          </p>
          <button className="text-xs text-gray-400 hover:text-gray-600" onClick={handleReset}>
            Cancel review
          </button>
        </div>
        <div className="w-full bg-gray-200 rounded-full h-1.5">
          <div
            className="bg-blue-600 h-1.5 rounded-full transition-all"
            style={{ width: `${((currentStep + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Step card */}
      <div className="card p-6 mb-4">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
            {StepIcon && <StepIcon size={20} className="text-blue-600" />}
          </div>
          <h2 className="text-xl font-bold text-gray-900 flex-1">{step.title}</h2>
          {'link' in step && step.link && (
            <Link to={step.link.to} className="text-xs font-medium text-blue-600 hover:underline">
              {step.link.label} →
            </Link>
          )}
        </div>

        {step.id === 'review-ongoing' ? (
          <div>
            <p className="text-sm text-gray-600 mb-4">
              Audiobooks, courses and long reads. Update where you are on each — anything behind pace or gone quiet is a
              good candidate for next week's top 3 or a session on Monday's list.
            </p>
            <OngoingQuickUpdate />
          </div>
        ) : step.id === 'plan-week' ? (
          <div>
            <p className="text-sm text-gray-600 mb-4">
              One overarching goal for the next 7 days, and the 3 tasks you want finished by this time next week. They're
              starred on the board and offered first when you pick each day's six.
            </p>
            {weekStart.creating && <LastWeekSummary />}
            <WeeklyPlanEditor draft={draft} onChange={setWeekDraft} />
            <p className="text-xs text-gray-400 mt-3">Saved when you complete the review.</p>
          </div>
        ) : (
        <div className="space-y-3">
          {step.items.map((item, i) => {
            const key = `${step.id}-${i}`;
            const isChecked = checked[key];
            return (
              <button
                key={key}
                onClick={() => toggleCheck(key)}
                className={`w-full flex items-start gap-3 p-3 rounded-xl border text-left transition-colors ${
                  isChecked
                    ? 'border-green-200 bg-green-50'
                    : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                }`}
              >
                <div
                  className={`w-5 h-5 mt-0.5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                    isChecked
                      ? 'bg-green-500 border-green-500'
                      : 'border-gray-300'
                  }`}
                >
                  {isChecked && <Check size={12} className="text-white" />}
                </div>
                <span
                  className={`text-sm ${
                    isChecked ? 'text-green-700 line-through' : 'text-gray-700'
                  }`}
                >
                  {item}
                </span>
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* Notes on last step */}
      {currentStep === STEPS.length - 1 && (
        <div className="card p-4 mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Review notes (optional)
          </label>
          <textarea
            className="textarea h-24"
            placeholder="Reflections, commitments, anything worth noting from this review..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      )}

      {/* Navigation */}
      <div className="flex gap-3">
        {currentStep > 0 && (
          <button
            className="btn-secondary"
            onClick={() => setCurrentStep((s) => s - 1)}
          >
            <ChevronLeft size={16} /> Back
          </button>
        )}
        <div className="flex-1" />
        {currentStep < STEPS.length - 1 ? (
          <button
            className="btn-primary"
            onClick={() => setCurrentStep((s) => s + 1)}
          >
            Next <ChevronRight size={16} />
          </button>
        ) : (
          <button className="btn-primary bg-green-600 hover:bg-green-700" onClick={handleFinish}>
            <Check size={16} /> Complete Review
          </button>
        )}
      </div>
    </div>
  );
}
