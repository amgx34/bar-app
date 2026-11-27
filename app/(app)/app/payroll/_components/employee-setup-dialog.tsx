'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Employee, TipMode, saveEmployee } from '../actions';
import { saveEmployeeTaxProfile } from '../tax-settings-actions';
import { employeeTaxFieldsFromForm, type EmployeeTaxForm } from '@/lib/payroll/tax/ui';
import type { PayType } from '@/lib/payroll/tip-pool';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Info } from 'lucide-react';
import { unrefused } from '@/lib/demo/refused';

const ROLES = [
  { value: 'bartender', label: 'Bartender' },
  { value: 'barback', label: 'Barback' },
  { value: 'server', label: 'Server' },
  { value: 'security', label: 'Security' },
  { value: 'manager', label: 'Manager' },
  { value: 'other', label: 'Other' },
];

const TIP_MODE_INFO: Record<string, string> = {
  pool: 'Tips are pooled and distributed proportionally based on hours worked',
  individual: 'Each employee keeps their own tracked tips (requires per-employee tip data in Z report imports)',
  sales_pct: "Tips are distributed based on each employee's sales percentage from Z report data",
  barback: 'Shares the barback cut of each night’s tip pool. How big that cut is, whether it grows when more barbacks work, and how it is divided between them are set in Settings → Tip & Pay',
  no_tip: 'Employee receives no tip payout: completely excluded from all tip calculations',
};

interface EmployeeSetupDialogProps {
  employee?: Employee;
  onClose: () => void;
  onSave: (employee: Employee) => void;
  /** Owner or manager. Without it the tax fields are not shown and not written. */
  canEditTax?: boolean;
}

export default function EmployeeSetupDialog({
  employee,
  onClose,
  onSave,
  canEditTax = false,
}: EmployeeSetupDialogProps) {
  const isNew = !employee;

  const [formData, setFormData] = useState<{
    name: string;
    role: string;
    payType: PayType;
    hourlyRate: string;
    tipMode: TipMode;
  }>({
    name: employee?.name ?? '',
    role: employee?.role ?? '',
    hourlyRate: employee?.hourly_rate?.toString() ?? '',
    tipMode: employee?.tip_mode ?? 'pool',
    payType: employee?.pay_type ?? 'percentage',
  });
  const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const [tax, setTax] = useState<EmployeeTaxForm>({
    classification: employee?.tax_classification ?? '',
    filingStatus: employee?.w4_filing_status ?? '',
    multipleJobs: employee?.w4_multiple_jobs ?? false,
    dependentsAmount: str(employee?.w4_dependents_amount),
    otherIncome: str(employee?.w4_other_income),
    deductions: str(employee?.w4_deductions),
    extraWithholding: str(employee?.w4_extra_withholding),
    exempt: employee?.w4_exempt ?? false,
  });
  const [isLoading, setIsLoading] = useState(false);
  // Set once the employee row is written but the tax call failed, so a retry
  // saves only the tax half instead of creating a second employee.
  const savedRef = useRef<Employee | null>(null);
  const [taxFailed, setTaxFailed] = useState(false);
  const closeDialog = () => (savedRef.current ? onSave(savedRef.current) : onClose());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isNew && !formData.name.trim()) {
      toast.error('Please enter a name');
      return;
    }
    if (!formData.role) {
      toast.error('Please select a role');
      return;
    }
    // Not asked of a tips-only person: they earn nothing per hour, so there is
    // no rate to enter and demanding one is a contradiction.
    if (formData.payType !== 'tips_only') {
      if (!formData.hourlyRate || parseFloat(formData.hourlyRate) <= 0) {
        toast.error('Please enter a valid hourly rate');
        return;
      }
    }

    // Tips only AND not tipped is nobody being paid anything. Always a slip.
    if (formData.payType === 'tips_only' && formData.tipMode === 'no_tip') {
      toast.error('Tips only and Not Tipped together would pay them nothing at all');
      return;
    }

    const taxResult = canEditTax ? employeeTaxFieldsFromForm(tax) : null;
    if (taxResult && !taxResult.ok) {
      toast.error(taxResult.error);
      return;
    }

    setIsLoading(true);
    try {
      // Always re-save the employee half, even on a tax retry: the user may
      // have corrected the rate or role since the failure, and skipping this
      // would drop those edits behind a success message. After a first save the
      // row exists, so a new employee is updated by id rather than duplicated.
      let saved = unrefused(await saveEmployee({
          id: savedRef.current?.id ?? employee?.id,
          name: isNew ? formData.name.trim() : employee!.name,
          role: formData.role,
          // Zero rather than NaN when the field was left empty for a
          // tips-only person, so the column keeps a number the engine can read.
          hourly_rate: formData.payType === 'tips_only'
            ? (parseFloat(formData.hourlyRate) || 0)
            : parseFloat(formData.hourlyRate),
          tip_mode: formData.tipMode,
          pay_type: formData.payType,
        }));
      if (taxResult && taxResult.ok) {
        try {
          const fields = unrefused(await saveEmployeeTaxProfile(saved.id, tax));
          saved = { ...saved, ...fields };
        } catch (err) {
          // Employee row is written; tax half is not. Stay open with the typed
          // values, and do not announce success.
          savedRef.current = saved;
          setTaxFailed(true);
          toast.error(
            `${saved.name} was saved, but the tax details were not (${err instanceof Error ? err.message : 'unknown error'}). Press Save again to retry, or Cancel to leave them unset.`,
          );
          return;
        }
      }
      savedRef.current = null;
      toast.success(isNew ? `${saved.name} added` : 'Changes saved');
      onSave(saved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save employee');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open onOpenChange={closeDialog}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? 'Add Employee' : 'Edit Employee'}</DialogTitle>
          {!isNew && (
            <DialogDescription>{employee!.name}</DialogDescription>
          )}
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 pt-1">
          {isNew && (
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Full name"
                autoFocus
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="role">Role</Label>
            <Select
              value={formData.role}
              onValueChange={(value) => {
                let tipMode = formData.tipMode;
                if (value === 'barback' && (tipMode === 'pool' || tipMode === 'individual')) {
                  tipMode = 'barback';
                } else if ((value === 'manager' || value === 'security') && tipMode === 'pool') {
                  tipMode = 'individual';
                }
                setFormData({ ...formData, role: value as string, tipMode });
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select a role" />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r.value} value={r.value as string}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="hourlyRate">Hourly Rate ($)</Label>
            <Input
              id="hourlyRate"
              type="number"
              step="0.01"
              min="0"
              value={formData.hourlyRate}
              onChange={(e) => setFormData({ ...formData, hourlyRate: e.target.value })}
              placeholder="15.00"
            />
          </div>

          {formData.role === 'security' ? (
            <div className="flex gap-2 rounded-lg border border-dashed p-3 text-sm">
              <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" />
              <p className="text-muted-foreground">
                Security staff are excluded from tip distribution
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="tipMode">Tip Distribution</Label>
              <Select
                value={formData.tipMode}
                onValueChange={(value) =>
                  setFormData({
                    ...formData,
                    tipMode: value as TipMode,
                    // Not Tipped hides the control below, so a stranded
                    // 'tips_only' would leave somebody earning nothing at all
                    // with no visible reason why.
                    payType: value === 'no_tip' && formData.payType === 'tips_only'
                      ? 'percentage'
                      : formData.payType,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {formData.role !== 'manager' && (
                    <SelectItem value="pool">Pool (split by hours)</SelectItem>
                  )}
                  <SelectItem value="barback">Barback (share of nightly pool)</SelectItem>
                  <SelectItem value="individual">Individual Tips</SelectItem>
                  <SelectItem value="sales_pct">Tips by Sales %</SelectItem>
                  <SelectItem value="no_tip">Not Tipped</SelectItem>
                </SelectContent>
              </Select>
              <div className="flex gap-2 rounded-lg bg-muted p-3 text-sm">
                <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" />
                <p className="text-muted-foreground">{TIP_MODE_INFO[formData.tipMode]}</p>
              </div>

              {/* Shown to anyone who takes tips, not just barbacks: "tips only"
                  is an arrangement a guest bartender or a contractor is on far
                  more often than a barback. Hidden for Not Tipped staff, where
                  the question has one right answer. */}
              {formData.tipMode !== 'no_tip' && (
                <div className="space-y-2 pt-1">
                  <Label htmlFor="payType">What they receive</Label>
                  <Select
                    value={formData.payType}
                    onValueChange={(value) =>
                      setFormData({ ...formData, payType: value as PayType })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Hourly wage + share of tips</SelectItem>
                      <SelectItem value="hourly">Hourly wage only</SelectItem>
                      <SelectItem value="tips_only">Tips only, no hourly wage</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="flex gap-2 rounded-lg bg-muted p-3 text-sm">
                    <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" />
                    <p className="text-muted-foreground">
                      {formData.payType === 'hourly'
                        ? 'Paid their hourly rate and nothing from the tip pool. A barback on this arrangement still holds their slot. Their share goes back to the bartenders rather than to the other barbacks.'
                        : formData.payType === 'tips_only'
                        ? 'Paid out of the tip pool only, with no wage for the hours they work. Their hours are still recorded, because both pools are split by hours worked.'
                        : 'Paid their hourly rate plus their share of the tips. This is the default.'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {canEditTax && (
            <div className="space-y-3 border-t pt-4">
              <div className="space-y-2">
                <Label htmlFor="taxClassification">Tax classification</Label>
                <Select
                  value={tax.classification || 'unclassified'}
                  onValueChange={(v) =>
                    setTax({ ...tax, classification: v === 'unclassified' ? '' : (v as string) })
                  }
                >
                  <SelectTrigger id="taxClassification">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unclassified">Unclassified</SelectItem>
                    <SelectItem value="w2">W-2 employee</SelectItem>
                    <SelectItem value="contractor_1099">1099 contractor</SelectItem>
                  </SelectContent>
                </Select>
                {!tax.classification && (
                  <p className="text-xs text-muted-foreground">
                    Not answered yet. This is not the same as a 1099 contractor.
                  </p>
                )}
              </div>

              {tax.classification === 'w2' && (
                <div className="space-y-3 rounded-lg bg-muted/40 p-3">
                  <p className="text-xs font-medium">Form W-4</p>
                  <div className="space-y-2">
                    <Label htmlFor="w4Status">Filing status (Step 1)</Label>
                    <Select
                      value={tax.filingStatus || 'none'}
                      onValueChange={(v) =>
                        setTax({ ...tax, filingStatus: v === 'none' ? '' : (v as string) })
                      }
                    >
                      <SelectTrigger id="w4Status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not set</SelectItem>
                        <SelectItem value="single">Single or married filing separately</SelectItem>
                        <SelectItem value="married_jointly">Married filing jointly</SelectItem>
                        <SelectItem value="head_of_household">Head of household</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={tax.multipleJobs}
                      onChange={(e) => setTax({ ...tax, multipleJobs: e.target.checked })}
                    />
                    Multiple jobs or spouse works (Step 2 checked)
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    {([
                      ['dependentsAmount', 'Dependents (Step 3, $)'],
                      ['otherIncome', 'Other income (4a, $)'],
                      ['deductions', 'Deductions (4b, $)'],
                      ['extraWithholding', 'Extra withholding (4c, $)'],
                    ] as const).map(([key, label]) => (
                      <div key={key} className="space-y-1">
                        <Label htmlFor={`w4-${key}`} className="text-xs">{label}</Label>
                        <Input
                          id={`w4-${key}`}
                          type="number"
                          step="0.01"
                          min="0"
                          value={tax[key]}
                          onChange={(e) => setTax({ ...tax, [key]: e.target.value })}
                        />
                      </div>
                    ))}
                  </div>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={tax.exempt}
                      onChange={(e) => setTax({ ...tax, exempt: e.target.checked })}
                    />
                    Claims exemption from federal income tax
                  </label>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={closeDialog}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Saving…' : taxFailed ? 'Retry tax details' : isNew ? 'Add Employee' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
