import React from "react";
'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect } from 'react';
import { Plus, Search, Filter, X, Fingerprint, User, Eye, Edit2, Trash2, MoreVertical, Shield, AlertCircle, CheckCircle, Building2 } from 'lucide-react';
import { db } from '../lib/db';
import { generateId, getCurrentDateTimeString, formatCurrency } from '../lib/utils';
import { ThreeDHeader } from '../components/ThreeDHeader';
import { EmployeeCard } from '../components/EmployeeCard';
import { BiometricScanButton } from '../components/BiometricScanner';
import { registerFingerprint, registerFaceId, authenticateFingerprint, authenticateFaceId, isBiometricRegistered, clearBiometricCredentials } from '../lib/biometric';
import { addAuditLog } from '../lib/audit';
import type { Employee, AttendanceStatus } from '../types';

interface EmployeesProps {
  onNavigate: (page: string) => void;
  onSelectEmployee: (id: string | null) => void;
}

export function Employees({ onNavigate, onSelectEmployee }: EmployeesProps) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    role: '',
    phone: '',
    monthlySalary: '',
  });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<Employee | null>(null);
  const [biometricAction, setBiometricAction] = useState<{
    employee: Employee;
    type: 'fingerprint' | 'faceid';
    action: 'register' | 'authenticate';
  } | null>(null);
  const [showBiometricScanner, setShowBiometricScanner] = useState(false);

  useEffect(() => {
    loadEmployees();
  }, []);

  const loadEmployees = async () => {
    const emps = await db.employees();
    setEmployees(emps);
  };

  const filteredEmployees = employees.filter(emp =>
    emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    emp.role.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleOpenAdd = () => {
    setFormData({ name: '', role: '', phone: '', monthlySalary: '' });
    setEditingEmployee(null);
    setShowAddModal(true);
  };

  const handleEdit = (emp: Employee) => {
    setEditingEmployee(emp);
    setFormData({
      name: emp.name,
      role: emp.role,
      phone: emp.phone,
      monthlySalary: emp.monthlySalary.toString(),
    });
    setShowAddModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = getCurrentDateTimeString();

    if (editingEmployee) {
      const updated: Employee = {
        ...editingEmployee,
        name: formData.name,
        role: formData.role,
        phone: formData.phone,
        monthlySalary: parseInt(formData.monthlySalary) || 0,
        updatedAt: now,
      };
      await db.updateEmployee(updated);
      await addAuditLog({
        action: 'EMPLOYEE_UPDATED',
        entityType: 'employee',
        entityId: updated.id,
        performedBy: 'admin',
        details: { name: updated.name, changes: formData },
      });
    } else {
      const newEmployee: Employee = {
        id: generateId(),
        name: formData.name,
        role: formData.role,
        phone: formData.phone,
        monthlySalary: parseInt(formData.monthlySalary) || 0,
        fingerprintRegistered: false,
        faceIdRegistered: false,
        createdAt: now,
        updatedAt: now,
      };
      await db.addEmployee(newEmployee);
      await addAuditLog({
        action: 'EMPLOYEE_CREATED',
        entityType: 'employee',
        entityId: newEmployee.id,
        performedBy: 'admin',
        details: { name: newEmployee.name },
      });
    }

    setShowAddModal(false);
    setFormData({ name: '', role: '', phone: '', monthlySalary: '' });
    setEditingEmployee(null);
    loadEmployees();
  };

  const handleDelete = async (emp: Employee) => {
    await db.deleteEmployee(emp.id);
    clearBiometricCredentials(emp.id);
    await addAuditLog({
      action: 'EMPLOYEE_DELETED',
      entityType: 'employee',
      entityId: emp.id,
      performedBy: 'admin',
      details: { name: emp.name },
    });
    loadEmployees();
    setShowDeleteConfirm(null);
  };

  const handleBiometricRegister = (emp: Employee, type: 'fingerprint' | 'faceid') => {
    if (isBiometricRegistered(emp, type)) return;
    setBiometricAction({ employee: emp, type, action: 'register' });
    setShowBiometricScanner(true);
  };

  const handleBiometricAuth = (emp: Employee, type: 'fingerprint' | 'faceid') => {
    if (!isBiometricRegistered(emp, type)) return;
    setBiometricAction({ employee: emp, type, action: 'authenticate' });
    setShowBiometricScanner(true);
  };

  const handleScannerComplete = async (success: boolean) => {
    if (!biometricAction) return;

    const { employee, type, action } = biometricAction;

    if (success) {
      if (action === 'register') {
        if (type === 'fingerprint') {
          const result = await registerFingerprint(employee.id, employee.name);
          if (result.success) {
            await db.updateEmployee({
              ...employee,
              fingerprintRegistered: true,
              fingerprintRegisteredAt: new Date().toISOString(),
              fingerprintCredentialId: result.credentialId,
              updatedAt: new Date().toISOString(),
            });
            await addAuditLog({
              action: 'FINGERPRINT_REGISTERED',
              entityType: 'biometric',
              entityId: employee.id,
              performedBy: 'admin',
              details: { employeeName: employee.name },
            });
          }
        } else {
          const result = await registerFaceId(employee.id, employee.name);
          if (result.success) {
            await db.updateEmployee({
              ...employee,
              faceIdRegistered: true,
              faceIdRegisteredAt: new Date().toISOString(),
              faceIdCredentialId: result.credentialId,
              updatedAt: new Date().toISOString(),
            });
            await addAuditLog({
              action: 'FACEID_REGISTERED',
              entityType: 'biometric',
              entityId: employee.id,
              performedBy: 'admin',
              details: { employeeName: employee.name },
            });
          }
        }
      }
      loadEmployees();
    }

    setShowBiometricScanner(false);
    setBiometricAction(null);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <ThreeDHeader subtitle={`Managing ${employees.length} Employees`} showTagline={false} />
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleOpenAdd}
          className="btn-primary flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          Add Employee
        </motion.button>
      </div>

      <motion.div className="card-elevated p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search employees by name or role..."
              className="input-field pl-12 pr-4"
            />
          </div>
          <div className="flex items-center gap-2 text-slate-400 text-sm">
            <Filter className="w-4 h-4" />
                <span>{filteredEmployees.length} of {employees.length}</span>
          </div>
        </div>
      </motion.div>

      <motion.div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredEmployees.map((emp, index) => (
          <EmployeeCard
            key={emp.id}
            employee={emp}
            onClick={() => onSelectEmployee(emp.id)}
            onEdit={(e) => { e.stopPropagation(); handleEdit(emp); }}
            onDelete={(e) => { e.stopPropagation(); setShowDeleteConfirm(emp); }}
            onViewDetails={(e) => { e.stopPropagation(); onSelectEmployee(emp.id); }}
          />
        ))}

        {filteredEmployees.length === 0 && employees.length === 0 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="col-span-full card-elevated p-12 text-center"
          >
            <Building2 className="w-16 h-16 mx-auto mb-4 text-slate-600" />
            <h3 className="text-3d-gold text-xl font-bold mb-2">No Employees Yet</h3>
            <p className="text-slate-400 mb-6">Add your first employee to get started</p>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleOpenAdd}
              className="btn-primary mx-auto"
            >
              <Plus className="w-5 h-5 mr-2" />
              Add Employee
            </motion.button>
          </motion.div>
        )}

        {filteredEmployees.length === 0 && employees.length > 0 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="col-span-full card-elevated p-12 text-center"
          >
            <Search className="w-16 h-16 mx-auto mb-4 text-slate-600" />
            <h3 className="text-3d-gold text-xl font-bold mb-2">No Matches Found</h3>
            <p className="text-slate-400">Try adjusting your search</p>
          </motion.div>
        )}
      </motion.div>

      <AnimatePresence>
        {showAddModal && (
          <motion.div
            key="add-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => setShowAddModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -20 }}
              transition={{ duration: 0.3 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-slate-900/95 backdrop-blur-xl rounded-2xl border border-slate-700/50 overflow-hidden"
            >
              <div className="p-6 border-b border-slate-800/50 flex items-center justify-between">
                <h3 className="text-3d-gold text-lg font-bold">{editingEmployee ? 'Edit Employee' : 'Add Employee'}</h3>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="p-2 rounded-xl glass-morphism border border-slate-700 text-slate-400 hover:text-slate-100 hover:border-slate-600 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Full Name</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Enter employee name"
                    className="input-field"
                    required
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Role</label>
                  <input
                    type="text"
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    placeholder="e.g., Sales Executive"
                    className="input-field"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Phone</label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91-XXXXXXXXXX"
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Monthly Salary (₹)</label>
                  <input
                    type="number"
                    value={formData.monthlySalary}
                    onChange={(e) => setFormData({ ...formData, monthlySalary: e.target.value })}
                    placeholder="e.g., 25000"
                    className="input-field"
                    required
                    min="0"
                    step="500"
                  />
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="flex-1 btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 btn-primary"
                  >
                    {editingEmployee ? 'Save Changes' : 'Add Employee'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showDeleteConfirm && (
          <motion.div
            key="delete-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => setShowDeleteConfirm(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -20 }}
              transition={{ duration: 0.3 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-slate-900/95 backdrop-blur-xl rounded-2xl border border-red-500/30 overflow-hidden"
            >
              <div className="p-6 border-b border-slate-800/50">
                <h3 className="text-red-300 text-lg font-bold flex items-center gap-2">
                  <AlertCircle className="w-5 h-5" />
                  Delete Employee
                </h3>
              </div>

              <div className="p-6 space-y-4">
                <p className="text-slate-300">Are you sure you want to delete <strong className="text-slate-100">{showDeleteConfirm.name}</strong>?</p>
                <p className="text-slate-500 text-sm">This will also remove all their attendance records and biometric data. This action cannot be undone.</p>

                <div className="flex gap-3 pt-4">
                  <button
                    onClick={() => setShowDeleteConfirm(null)}
                    className="flex-1 btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleDelete(showDeleteConfirm)}
                    className="flex-1 btn-secondary"
                    style={{ background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                  >
                    Delete Permanently
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showBiometricScanner && biometricAction && (
          <motion.div
            key="biometric-scanner"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-sm"
            onClick={() => { setShowBiometricScanner(false); setBiometricAction(null); }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -20 }}
              transition={{ duration: 0.3 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg"
            >
              {biometricAction.action === 'register' ? (
                <BiometricScanner
                  type={biometricAction.type}
                  employeeName={biometricAction.employee.name}
                  onComplete={handleScannerComplete}
                  onCancel={() => { setShowBiometricScanner(false); setBiometricAction(null); }}
                  isRegistration={true}
                />
              ) : (
                <BiometricScanner
                  type={biometricAction.type}
                  employeeName={biometricAction.employee.name}
                  onComplete={handleScannerComplete}
                  onCancel={() => { setShowBiometricScanner(false); setBiometricAction(null); }}
                  isRegistration={false}
                />
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

import { BiometricScanner } from '../components/BiometricScanner';