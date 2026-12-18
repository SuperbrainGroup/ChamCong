import React, { useMemo } from 'react';
import { Department, JobPosition, TrainingTarget } from '../../types';
import { Lock } from 'lucide-react';

interface TargetMatrixSelectorProps {
  departments: Department[];
  positions: JobPosition[];
  value: TrainingTarget[];
  onChange: (next: TrainingTarget[]) => void;
  lockedDepartmentId?: number | null;
}

export const TargetMatrixSelector: React.FC<TargetMatrixSelectorProps> = ({
  departments,
  positions,
  value,
  onChange,
  lockedDepartmentId
}) => {
  const isLockedDept = Boolean(lockedDepartmentId);

  const visibleDepartments = useMemo(() => {
    if (lockedDepartmentId) {
      return departments.filter(d => d.id === lockedDepartmentId);
    }
    return departments;
  }, [departments, lockedDepartmentId]);

  const allDeptsSelected = useMemo(() => {
    if (isLockedDept) return false;
    return value.some(t => t.departmentId === null);
  }, [value, isLockedDept]);

  const allPositionsSelected = useMemo(() => {
    return value.some(t => t.positionId === null && (isLockedDept ? t.departmentId === lockedDepartmentId : true));
  }, [value, isLockedDept, lockedDepartmentId]);

  const selectedDeptIds = useMemo(() => {
    if (lockedDepartmentId) return new Set<number>([lockedDepartmentId]);
    const set = new Set<number>();
    value.forEach(t => {
      if (t.departmentId !== null) set.add(t.departmentId);
    });
    return set;
  }, [value, lockedDepartmentId]);

  const selectedPosIds = useMemo(() => {
    const set = new Set<number>();
    value.forEach(t => {
      if (t.positionId !== null) set.add(t.positionId);
    });
    return set;
  }, [value]);

  const toggleAllDepts = (checked: boolean) => {
    if (isLockedDept) return;
    if (checked) {
      if (allPositionsSelected || selectedPosIds.size === 0) {
        onChange([{ departmentId: null, positionId: null }]);
      } else {
        onChange(Array.from(selectedPosIds).map(pid => ({ departmentId: null, positionId: pid })));
      }
    } else {
      const firstDept = visibleDepartments[0]?.id;
      if (!firstDept) {
        onChange([]);
        return;
      }
      onChange([{ departmentId: firstDept, positionId: null }]);
    }
  };

  const toggleAllPositions = (checked: boolean) => {
    if (checked) {
      if (allDeptsSelected) {
        onChange([{ departmentId: null, positionId: null }]);
      } else if (lockedDepartmentId) {
        onChange([{ departmentId: lockedDepartmentId, positionId: null }]);
      } else {
        const depts = selectedDeptIds.size > 0
          ? Array.from(selectedDeptIds)
          : visibleDepartments.slice(0, 1).map(d => d.id);
        onChange(depts.map(did => ({ departmentId: did, positionId: null })));
      }
    } else {
      // Switch from "all positions" to explicit positions (pre-select first position if available)
      const scopedPositions = positions.filter(p =>
        allDeptsSelected || selectedDeptIds.has(p.departmentId)
      );
      if (scopedPositions.length > 0) {
        onChange(
          scopedPositions.map(p => ({
            departmentId: allDeptsSelected ? null : p.departmentId,
            positionId: p.id
          }))
        );
      } else {
        onChange(lockedDepartmentId ? [{ departmentId: lockedDepartmentId, positionId: null }] : []);
      }
    }
  };

  const toggleDepartment = (deptId: number, checked: boolean) => {
    if (isLockedDept) return;
    const nextDepts = new Set(selectedDeptIds);
    if (checked) nextDepts.add(deptId);
    else nextDepts.delete(deptId);

    if (allPositionsSelected) {
      onChange(Array.from(nextDepts).map(did => ({ departmentId: did, positionId: null })));
      return;
    }

    const nextTargets: TrainingTarget[] = [];
    nextDepts.forEach(did => {
      const deptPositions = positions.filter(p => p.departmentId === did && selectedPosIds.has(p.id));
      if (deptPositions.length > 0) {
        deptPositions.forEach(p => nextTargets.push({ departmentId: did, positionId: p.id }));
      } else {
        nextTargets.push({ departmentId: did, positionId: null });
      }
    });
    onChange(nextTargets);
  };

  const togglePosition = (pos: JobPosition, checked: boolean) => {
    const nextPos = new Set(selectedPosIds);
    if (checked) nextPos.add(pos.id);
    else nextPos.delete(pos.id);

    if (allDeptsSelected) {
      if (nextPos.size === 0) {
        onChange([{ departmentId: null, positionId: null }]);
      } else {
        onChange(Array.from(nextPos).map(pid => ({ departmentId: null, positionId: pid })));
      }
      return;
    }

    const nextDepts = new Set(selectedDeptIds);
    if (checked) nextDepts.add(pos.departmentId);

    const nextTargets: TrainingTarget[] = [];
    nextDepts.forEach(did => {
      const deptPositions = positions.filter(p => p.departmentId === did && nextPos.has(p.id));
      if (deptPositions.length > 0) {
        deptPositions.forEach(p => nextTargets.push({ departmentId: did, positionId: p.id }));
      } else if (!checked && did === pos.departmentId) {
        // Keep department with all positions if user unchecked last position? No, remove if unchecked
      } else {
        nextTargets.push({ departmentId: did, positionId: null });
      }
    });

    if (nextTargets.length === 0 && lockedDepartmentId) {
      nextTargets.push({ departmentId: lockedDepartmentId, positionId: null });
    }
    onChange(nextTargets);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
          Phân quyền áp dụng (Phòng ban × Chức danh)
        </div>
        {isLockedDept && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            <Lock size={12} /> Khóa phạm vi phòng ban của bạn
          </span>
        )}
      </div>

      {/* Quick toggles */}
      <div className="flex flex-wrap gap-4 pb-2 border-b border-slate-200">
        {!isLockedDept && (
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={allDeptsSelected}
              onChange={(e) => toggleAllDepts(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#0056B3]"
            />
            Tất cả phòng ban
          </label>
        )}
        <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={allPositionsSelected}
            onChange={(e) => toggleAllPositions(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-[#0056B3]"
          />
          {isLockedDept ? 'Tất cả chức vụ trong phòng' : 'Tất cả chức vụ'}
        </label>
      </div>

      {/* Hierarchical Department -> Positions list */}
      {(!allDeptsSelected || !allPositionsSelected) && (
        <div className="max-h-56 overflow-y-auto space-y-2.5 pr-1">
          {visibleDepartments.map(dept => {
            const deptPositions = positions.filter(p => p.departmentId === dept.id && p.isActive !== false);
            const isDeptChecked = allDeptsSelected || selectedDeptIds.has(dept.id);

            return (
              <div key={dept.id} className="rounded-lg border border-slate-200 bg-white p-2.5">
                <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDeptChecked}
                    disabled={isLockedDept || allDeptsSelected}
                    onChange={(e) => toggleDepartment(dept.id, e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0056B3]"
                  />
                  <span>{dept.name}</span>
                </label>

                {!allPositionsSelected && deptPositions.length > 0 && (
                  <div className="mt-2 pl-6 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {deptPositions.map(pos => (
                      <label key={pos.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedPosIds.has(pos.id)}
                          onChange={(e) => togglePosition(pos, e.target.checked)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-[#0056B3]"
                        />
                        <span className="truncate">{pos.title}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {allDeptsSelected && allPositionsSelected && (
        <p className="text-xs text-slate-500">
          Áp dụng tự động cho <strong>toàn bộ nhân viên</strong> thuộc tất cả phòng ban và chức vụ trong cơ sở.
        </p>
      )}
    </div>
  );
};
