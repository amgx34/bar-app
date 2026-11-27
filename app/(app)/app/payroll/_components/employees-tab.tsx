'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Employee, archiveEmployee, restoreEmployee, bulkSetTipMode } from '../actions';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import EmployeeSetupDialog from './employee-setup-dialog';
import { Plus, Archive, ArchiveRestore, UserCheck, AlertTriangle, Users } from 'lucide-react';
import { unrefused } from '@/lib/demo/refused';

const ROLE_STYLES: Record<string, string> = {
  bartender: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  barback: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
  server: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  manager: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
  security: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  other: 'bg-muted text-muted-foreground',
};

const TIP_MODE_LABELS: Record<string, string> = {
  pool: 'Pool',
  barback: 'Barback',
  individual: 'Individual',
  sales_pct: 'Sales %',
  no_tip: 'Not Tipped',
};

interface EmployeesTabProps {
  employees: Employee[];
  /** Owner or manager may edit an employee's tax profile. */
  canEditTax?: boolean;
}

export default function EmployeesTab({ employees: initialEmployees, canEditTax = false }: EmployeesTabProps) {
  const router = useRouter();
  const [employees, setEmployees] = useState<Employee[]>(initialEmployees);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Archiving, not deleting: a delete would erase what the person was paid. They
  // leave the roster, but their pay, tips and payouts stay in the books.
  const handleArchive = async (employee: Employee) => {
    if (!confirm(`Archive ${employee.name}? They leave the roster and the add-to-shift list. Their past pay, tips and payouts stay in the books, and you can restore them later.`)) return;

    setBusyId(employee.id);
    try {
      unrefused(await archiveEmployee(employee.id));
      setEmployees((prev) => prev.map((e) => (e.id === employee.id ? { ...e, archived_at: new Date().toISOString() } : e)));
      toast.success(`${employee.name} archived`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to archive employee');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (employee: Employee) => {
    setBusyId(employee.id);
    try {
      unrefused(await restoreEmployee(employee.id));
      setEmployees((prev) => prev.map((e) => (e.id === employee.id ? { ...e, archived_at: null } : e)));
      toast.success(`${employee.name} restored`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to restore employee');
    } finally {
      setBusyId(null);
    }
  };

  const roster = employees.filter((e) => !e.archived_at);
  const archived = employees.filter((e) => !!e.archived_at);
  const configured = roster.filter((e) => e.role && e.hourly_rate !== null);
  const unconfigured = roster.filter((e) => !e.role || e.hourly_rate === null);

  const handleBulkTipMode = async (mode: 'pool' | 'individual' | 'sales_pct') => {
    const labels = { pool: 'Tip Pool', individual: 'Individual Tips', sales_pct: 'Sales %' };
    const note =
      mode === 'pool'
        ? 'Security and managers are excluded.'
        : 'Security is excluded.';
    if (!confirm(`Set all eligible employees to ${labels[mode]}? ${note}`)) return;

    try {
      const { updated } = unrefused(await bulkSetTipMode(mode));
      setEmployees((prev) =>
        prev.map((e) => {
          if (e.role === 'security') return e;
          if (mode === 'pool' && e.role === 'manager') return e;
          return { ...e, tip_mode: mode };
        })
      );
      toast.success(`${updated} employee${updated !== 1 ? 's' : ''} set to ${labels[mode]}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update tip modes');
    }
  };

  return (
    <div className="space-y-5">
      {/* Wraps on a phone. The count block plus the "Set all tips" button group
          measured ~500px side by side, which pushed the Employees tab 130px
          wider than a 375px viewport and scrolled the whole page sideways. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
            <Users className="h-4 w-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-medium">
              {roster.length} {roster.length === 1 ? 'employee' : 'employees'}
            </p>
            <p className="text-xs text-muted-foreground">
              {configured.length} configured
              {unconfigured.length > 0 && (
                <span className="text-yellow-800 dark:text-yellow-400">
                  {' '}· {unconfigured.length} incomplete
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {roster.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1">
              <span className="text-xs text-muted-foreground pr-1">Set all tips:</span>
              <button
                onClick={() => handleBulkTipMode('pool')}
                className="rounded px-2 py-0.5 text-xs font-medium hover:bg-muted transition-colors"
              >
                Pool
              </button>
              <button
                onClick={() => handleBulkTipMode('individual')}
                className="rounded px-2 py-0.5 text-xs font-medium hover:bg-muted transition-colors"
              >
                Individual
              </button>
              <button
                onClick={() => handleBulkTipMode('sales_pct')}
                className="rounded px-2 py-0.5 text-xs font-medium hover:bg-muted transition-colors"
              >
                Sales %
              </button>
            </div>
          )}
          <Button size="sm" onClick={() => setIsAddingNew(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Add Employee
          </Button>
        </div>
      </div>

      {roster.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted mb-3">
            <Users className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="font-medium text-muted-foreground">No employees yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add employees manually or import shift data from CSV
          </p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => setIsAddingNew(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Add First Employee
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="pl-4">Name</TableHead>
                {/* Six nowrap columns measured 571px inside a 343px card, so a
                    phone had to swipe sideways to reach Edit. Role and status
                    ride under the name below `sm`; tip mode is the one column
                    a manager does not need on a phone, so it waits for `md`.
                    Rate and Actions stay — they are why this screen is open. */}
                <TableHead className="hidden sm:table-cell">Role</TableHead>
                <TableHead className="text-right">Hourly Rate</TableHead>
                <TableHead className="hidden md:table-cell">Tip Mode</TableHead>
                <TableHead className="hidden sm:table-cell">Status</TableHead>
                <TableHead className="pr-4 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roster.map((employee) => {
                const incomplete = !employee.role || employee.hourly_rate === null;
                return (
                  <TableRow
                    key={employee.id}
                    className={incomplete ? 'bg-yellow-50/40 dark:bg-yellow-950/10' : ''}
                  >
                    <TableCell className="pl-4 font-medium whitespace-normal">
                      {employee.name}
                      {/* A null classification is a question nobody has answered,
                          deliberately not the same as a 1099 (a decision). */}
                      {canEditTax && !employee.tax_classification && (
                        <span className="ml-2 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          Unclassified
                        </span>
                      )}
                      {canEditTax && employee.tax_classification && (
                        <span className="ml-2 inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          {employee.tax_classification === 'w2' ? 'W-2' : '1099'}
                        </span>
                      )}
                      {/* Same two facts as the hidden columns, stacked. */}
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 sm:hidden">
                        <span className="text-xs font-normal capitalize text-muted-foreground">
                          {employee.role ?? 'No role'}
                        </span>
                        {incomplete && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-yellow-700 dark:text-yellow-400">
                            <AlertTriangle className="h-3 w-3" />
                            Incomplete
                          </span>
                        )}
                      </span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {employee.role ? (
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                            ROLE_STYLES[employee.role] ?? ROLE_STYLES.other
                          }`}
                        >
                          {employee.role}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {employee.hourly_rate != null ? (
                        `$${employee.hourly_rate.toFixed(2)}`
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                      {employee.role === 'security'
                        ? <span className="text-muted-foreground">-</span>
                        : TIP_MODE_LABELS[employee.tip_mode] ?? 'Pool'}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {incomplete ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-yellow-700 dark:text-yellow-400">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Incomplete
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 dark:text-green-300">
                          <UserCheck className="h-3.5 w-3.5" />
                          Active
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => setEditingEmployee(employee)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          // Named per row: a screen reader hears seven identical
                          // "button" nodes otherwise, with no way to tell whose.
                          aria-label={`Archive ${employee.name}`}
                          title="Archive"
                          onClick={() => handleArchive(employee)}
                          disabled={busyId === employee.id}
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {archived.length > 0 && (
        <details className="rounded-xl border">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
            Archived ({archived.length})
          </summary>
          <ul className="divide-y border-t">
            {archived.map((employee) => (
              <li key={employee.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 truncate text-muted-foreground">{employee.name}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1.5 px-2.5 text-xs"
                  aria-label={`Restore ${employee.name}`}
                  onClick={() => handleRestore(employee)}
                  disabled={busyId === employee.id}
                >
                  <ArchiveRestore className="h-3.5 w-3.5" /> Restore
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {(editingEmployee || isAddingNew) && (
        <EmployeeSetupDialog
          employee={editingEmployee ?? undefined}
          canEditTax={canEditTax}
          onClose={() => {
            setEditingEmployee(null);
            setIsAddingNew(false);
          }}
          onSave={(saved) => {
            if (editingEmployee) {
              setEmployees((prev) => prev.map((e) => (e.id === saved.id ? saved : e)));
            } else {
              setEmployees((prev) => [...prev, saved]);
            }
            setEditingEmployee(null);
            setIsAddingNew(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
