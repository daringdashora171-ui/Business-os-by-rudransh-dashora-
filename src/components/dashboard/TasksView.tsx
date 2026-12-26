import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Clock, Plus, Trash2 } from 'lucide-react';
import { Button, Dialog, Input, Label, Select, Textarea } from '../ui/primitives';
import { authFetch } from '../../lib/firebase';
import { cn, formatDate } from '../../lib/utils';
import type { Business, TaskRecord } from '../../types';

export function TasksView({ business, onDataChanged }: { business: Business; onDataChanged: () => void }) {
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | TaskRecord['status']>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    assignee: '',
    priority: 'medium' as TaskRecord['priority'],
    dueDate: '',
    recurrence: 'none' as TaskRecord['recurrence'],
  });

  async function loadTasks() {
    setLoading(true);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/tasks`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load tasks.');
      setTasks(data.tasks ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tasks.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTasks();
  }, [business.id]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description.trim(),
          assignee: form.assignee.trim() || 'Unassigned',
          priority: form.priority,
          status: 'todo',
          dueDate: form.dueDate,
          recurrence: form.recurrence,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to create task.');
      setModalOpen(false);
      setForm({ title: '', description: '', assignee: '', priority: 'medium', dueDate: '', recurrence: 'none' });
      await loadTasks();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create task.');
    } finally {
      setSaving(false);
    }
  }

  async function cycleStatus(task: TaskRecord) {
    const next: TaskRecord['status'] =
      task.status === 'todo' ? 'in_progress' : task.status === 'in_progress' ? 'done' : 'todo';
    try {
      const res = await authFetch(`/api/businesses/${business.id}/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) return;
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)));
      onDataChanged();
    } catch {
      setError('Unable to update task status.');
    }
  }

  async function handleDelete(id: number) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/tasks/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      setTasks((prev) => prev.filter((t) => t.id !== id));
      onDataChanged();
    } catch {
      setError('Unable to delete task.');
    }
  }

  const filtered = tasks.filter((t) => statusFilter === 'all' || t.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFF1F6]">
          {[
            { id: 'all', label: 'All' },
            { id: 'todo', label: 'To Do' },
            { id: 'in_progress', label: 'In Progress' },
            { id: 'done', label: 'Done' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as 'all' | TaskRecord['status'])}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                statusFilter === tab.id
                  ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
                  : 'text-[#525D6D] hover:text-[#0B0F19]',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Button onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" />
          New Task
        </Button>
      </div>

      {error ? (
        <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 text-xs text-[#991B1B]">
          {error}
        </div>
      ) : null}

      <div className="rounded-xl border border-[#E6E9EF] bg-white overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-[#647082]">Loading tasks…</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#647082]">
            No tasks match this view. Create a task or recurring team workflow to get started.
          </div>
        ) : (
          <div className="divide-y divide-[#F0F2F6]">
            {filtered.map((task) => (
              <div key={task.id} className="px-5 py-4 flex items-start justify-between gap-4 hover:bg-[#FAFBFD] transition-colors">
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => cycleStatus(task)}
                    aria-label={`Advance status for ${task.title}`}
                    className="mt-0.5 text-[#525D6D] hover:text-[#2563EB] shrink-0"
                  >
                    {task.status === 'done' ? (
                      <CheckCircle2 className="w-5 h-5 text-[#15803D]" />
                    ) : task.status === 'in_progress' ? (
                      <Clock className="w-5 h-5 text-[#2563EB]" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p
                      className={cn(
                        'text-sm font-medium text-[#0B0F19]',
                        task.status === 'done' && 'line-through text-[#7A8595]',
                      )}
                    >
                      {task.title}
                      {task.isSample ? <span className="ml-2 text-[11px] font-normal text-[#8A94A3]">· Sample</span> : null}
                    </p>
                    {task.description ? (
                      <p className="text-xs text-[#525D6D] mt-0.5">{task.description}</p>
                    ) : null}
                    <p className="text-xs text-[#647082] mt-1.5">
                      {task.assignee} · Priority: {task.priority}
                      {task.recurrence !== 'none' ? ` · Repeats ${task.recurrence}` : ''}
                      {task.dueDate ? ` · Due ${formatDate(task.dueDate)}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => cycleStatus(task)}
                    className="text-xs text-[#525D6D] hover:text-[#0B0F19] px-2.5 py-1 rounded-md border border-[#E2E6EE] bg-white capitalize"
                  >
                    {task.status.replace('_', ' ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(task.id)}
                    aria-label={`Delete ${task.title}`}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#647082] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title="Create Task" description="Assign an owner, priority, deadline, and optional recurrence.">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <Label htmlFor="task-title">Title *</Label>
            <Input
              id="task-title"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Review vendor invoices for this month"
            />
          </div>
          <div>
            <Label htmlFor="task-desc">Details</Label>
            <Textarea
              id="task-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Optional instructions or checklist notes…"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="task-assignee">Assignee</Label>
              <Input
                id="task-assignee"
                value={form.assignee}
                onChange={(e) => setForm({ ...form, assignee: e.target.value })}
                placeholder="Jordan"
              />
            </div>
            <div>
              <Label htmlFor="task-due">Due date</Label>
              <Input
                id="task-due"
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="task-priority">Priority</Label>
              <Select
                id="task-priority"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as TaskRecord['priority'] })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="task-rec">Recurrence</Label>
              <Select
                id="task-rec"
                value={form.recurrence}
                onChange={(e) => setForm({ ...form, recurrence: e.target.value as TaskRecord['recurrence'] })}
              >
                <option value="none">One-time</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating…' : 'Create Task'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
