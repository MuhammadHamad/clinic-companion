import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Eye, EyeOff, UserPlus } from 'lucide-react';
import { useToast } from '@/hooks';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks';
import type { AppRole } from '@/contexts/TenantContext';
import { clinicUsersApi } from '@/lib/clinicUsersApi';

type ClinicUserRow = {
  user_id: string;
  role: AppRole;
  created_at: string | null;
  email: string | null;
  first_name: unknown;
  last_name: unknown;
};

export default function Users() {
  const { toast } = useToast();
  const { user } = useAuth();
  const { isLoading: isRoleLoading, isAdmin } = useUserRole();

  const [isLoading, setIsLoading] = useState(false);
  const [users, setUsers] = useState<ClinicUserRow[]>(() => {
    const cached = clinicUsersApi.getCachedList();
    return (cached?.users || []) as ClinicUserRow[];
  });
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [removeState, setRemoveState] = useState<{ open: boolean; user: ClinicUserRow | null }>({ open: false, user: null });
  const [isRemoving, setIsRemoving] = useState(false);
  const [roleChangeState, setRoleChangeState] = useState<{ open: boolean; user: ClinicUserRow | null; nextRole: Exclude<AppRole, 'super_admin'> | null }>({
    open: false,
    user: null,
    nextRole: null,
  });
  const [isUpdatingRole, setIsUpdatingRole] = useState(false);

  const [addForm, setAddForm] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    role: 'receptionist' as Exclude<AppRole, 'super_admin'>,
  });
  const [showAddPasswords, setShowAddPasswords] = useState(false);
  const [addErrors, setAddErrors] = useState<{ email?: string; password?: string; confirmPassword?: string }>({});

  const fetchUsers = async (opts?: { silent?: boolean }) => {
    const silent = Boolean(opts?.silent);
    if (!silent) setIsLoading(true);
    try {
      const res = await clinicUsersApi.list();
      const next = (res.users || []) as ClinicUserRow[];
      setUsers(next);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load users';
      toast({ title: 'Error', description: msg, variant: 'destructive' });
      if (!silent) setUsers([]);
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isRoleLoading && isAdmin) {
      // Stale-while-revalidate: if we already have cached rows, refresh silently.
      if (users.length > 0) {
        void fetchUsers({ silent: true });
      } else {
        fetchUsers();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRoleLoading, isAdmin]);

  const slotsInfo = useMemo(() => {
    // Limit is 3 total users per clinic INCLUDING the admin running this screen.
    // The API list may already include the admin, so count unique user_ids.
    const ids = new Set<string>();
    for (const u of users) {
      if (u?.user_id) ids.add(u.user_id);
    }
    if (user?.id) ids.add(user.id);
    const used = ids.size;
    const max = 3;
    return { used, max, remaining: Math.max(0, max - used) };
  }, [users, user?.id]);

  if (isRoleLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-muted-foreground">Loading…</p>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  const ROLE_LABEL: Record<string, string> = { admin: 'Admin', dentist: 'Dentist', receptionist: 'Receptionist' };
  const isFull = slotsInfo.used >= slotsInfo.max;

  const openAdd = () => {
    setAddForm({ email: '', password: '', confirmPassword: '', role: 'receptionist' });
    setAddErrors({});
    setShowAddPasswords(false);
    setIsAddOpen(true);
  };

  const handleCreate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSubmitting) return;
    const email = addForm.email.trim();
    const password = addForm.password;
    const confirmPassword = addForm.confirmPassword;
    const role = addForm.role;

    const errors: typeof addErrors = {};
    if (!email) errors.email = 'Enter their email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = 'Check the email address, like name@example.com.';
    if (!password) errors.password = 'Choose a password for them.';
    else if (password.length < 6) errors.password = 'Use at least 6 characters.';
    if (!errors.password && password !== confirmPassword) errors.confirmPassword = 'The two passwords are different.';
    setAddErrors(errors);
    const first = (['email', 'password', 'confirmPassword'] as const).find((k) => errors[k]);
    if (first) {
      window.setTimeout(() => document.getElementById(first === 'confirmPassword' ? 'confirm-password' : first)?.focus(), 0);
      return;
    }

    if (isFull) {
      toast({ title: 'The clinic is full', description: `A clinic can have ${slotsInfo.max} people, you included. Remove someone first.`, variant: 'destructive' });
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await clinicUsersApi.create({ email, password, role });
      setIsAddOpen(false);
      setAddForm({ email: '', password: '', confirmPassword: '', role: 'receptionist' });
      setUsers((prev) => {
        const nextRow: ClinicUserRow = {
          user_id: created.user_id,
          role: created.role,
          created_at: new Date().toISOString(),
          email,
          first_name: null,
          last_name: null,
        };
        if (prev.some((u) => u.user_id === created.user_id)) return prev;
        return [nextRow, ...prev];
      });
      void fetchUsers({ silent: true });
      toast({ title: 'User added', description: `${email} can now sign in with the password you chose. Share it with them in person.` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Check your connection and try again.';
      toast({ title: 'Could not add the user', description: msg, variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateRole = async (userId: string, role: Exclude<AppRole, 'super_admin'>, prevRole: Exclude<AppRole, 'super_admin'>) => {
    setIsUpdatingRole(true);
    setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, role } : u)));
    try {
      await clinicUsersApi.updateRole({ userId, role });
      void fetchUsers({ silent: true });
      toast({ title: 'Role changed', description: `Now ${ROLE_LABEL[role] || role}.` });
    } catch (e) {
      setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, role: prevRole } : u)));
      const msg = e instanceof Error ? e.message : 'Check your connection and try again.';
      toast({ title: 'Could not change the role', description: msg, variant: 'destructive' });
    } finally {
      setIsUpdatingRole(false);
    }
  };

  const handleRemove = async (userId: string) => {
    setIsRemoving(true);
    const snapshot = users;
    setUsers((prev) => prev.filter((u) => u.user_id !== userId));
    try {
      await clinicUsersApi.remove({ userId });
      void fetchUsers({ silent: true });
      toast({ title: 'Access removed', description: 'They can no longer sign in to this clinic.' });
    } catch (e) {
      setUsers(snapshot);
      const msg = e instanceof Error ? e.message : 'Check your connection and try again.';
      toast({ title: 'Could not remove access', description: msg, variant: 'destructive' });
    } finally {
      setIsRemoving(false);
      setRemoveState({ open: false, user: null });
    }
  };

  const fieldError = (id: string, message?: string) =>
    message ? (
      <p id={`${id}-error`} role="alert" className="text-sm font-medium text-destructive">
        {message}
      </p>
    ) : null;

  return (
    <div className="min-h-screen bg-background">
      <Header
        title="Users"
        subtitle={`Who can sign in to this clinic. Up to ${slotsInfo.max} people, you included.`}
        actions={
          <Button type="button" onClick={openAdd} disabled={isFull} title={isFull ? 'The clinic is full. Remove someone first.' : undefined}>
            <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
            Add user
          </Button>
        }
      />

      <AlertDialog
        open={removeState.open}
        onOpenChange={(open) => {
          if (isRemoving) return;
          setRemoveState((p) => ({ ...p, open, user: open ? p.user : null }));
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove access?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeState.user?.email || 'This person'} will no longer be able to sign in to this clinic. Patients, bills and everything else they
              entered stay as they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isRemoving}>Keep access</AlertDialogCancel>
            <AlertDialogAction
              disabled={isRemoving || !removeState.user}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (!removeState.user) return;
                void handleRemove(removeState.user.user_id);
              }}
            >
              {isRemoving ? 'Removing…' : 'Remove access'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={roleChangeState.open}
        onOpenChange={(open) => {
          if (isUpdatingRole) return;
          setRoleChangeState((p) => ({ ...p, open, user: open ? p.user : null, nextRole: open ? p.nextRole : null }));
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change the role?</AlertDialogTitle>
            <AlertDialogDescription>
              {roleChangeState.user?.email || 'This person'} becomes {ROLE_LABEL[roleChangeState.nextRole || ''] || 'the new role'}.{' '}
              {roleChangeState.nextRole === 'dentist'
                ? 'They will see Today, Schedule, Patients and Reports, and no longer Billing.'
                : 'They will see Today, Schedule, Patients and Billing, and no longer Reports.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isUpdatingRole}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isUpdatingRole || !roleChangeState.user || !roleChangeState.nextRole}
              onClick={(e) => {
                e.preventDefault();
                const target = roleChangeState.user;
                const nextRole = roleChangeState.nextRole;
                if (!target || !nextRole) return;
                setRoleChangeState({ open: false, user: null, nextRole: null });
                void handleUpdateRole(target.user_id, nextRole, target.role as Exclude<AppRole, 'super_admin'>);
              }}
            >
              {isUpdatingRole ? 'Changing…' : 'Change role'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isAddOpen} onOpenChange={(open) => !isSubmitting && setIsAddOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a user</DialogTitle>
            <DialogDescription>They sign in with this email and the password you choose here.</DialogDescription>
          </DialogHeader>

          <form id="add-user-form" onSubmit={handleCreate} noValidate className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                inputMode="email"
                value={addForm.email}
                aria-invalid={!!addErrors.email}
                aria-describedby={addErrors.email ? 'email-error' : undefined}
                onChange={(e) => {
                  setAddForm((p) => ({ ...p, email: e.target.value }));
                  setAddErrors((p) => ({ ...p, email: undefined }));
                }}
                placeholder="name@example.com"
                autoComplete="off"
              />
              {fieldError('email', addErrors.email)}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <div className="flex gap-2">
                <Input
                  id="password"
                  type={showAddPasswords ? 'text' : 'password'}
                  value={addForm.password}
                  aria-invalid={!!addErrors.password}
                  aria-describedby={addErrors.password ? 'password-error' : undefined}
                  onChange={(e) => {
                    setAddForm((p) => ({ ...p, password: e.target.value }));
                    setAddErrors((p) => ({ ...p, password: undefined, confirmPassword: undefined }));
                  }}
                  autoComplete="new-password"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="shrink-0"
                  onClick={() => setShowAddPasswords((v) => !v)}
                  aria-label={showAddPasswords ? 'Hide password' : 'Show password'}
                >
                  {showAddPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              {fieldError('password', addErrors.password)}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm-password">Type the password again</Label>
              <Input
                id="confirm-password"
                type={showAddPasswords ? 'text' : 'password'}
                value={addForm.confirmPassword}
                aria-invalid={!!addErrors.confirmPassword}
                aria-describedby={addErrors.confirmPassword ? 'confirm-password-error' : undefined}
                onChange={(e) => {
                  setAddForm((p) => ({ ...p, confirmPassword: e.target.value }));
                  setAddErrors((p) => ({ ...p, confirmPassword: undefined }));
                }}
                autoComplete="new-password"
              />
              {fieldError('confirm-password', addErrors.confirmPassword)}
            </div>

            <div className="space-y-2">
              <Label htmlFor="add-role">Role</Label>
              <Select value={addForm.role} onValueChange={(v) => setAddForm((p) => ({ ...p, role: v as Exclude<AppRole, 'super_admin'> }))}>
                <SelectTrigger id="add-role">
                  <SelectValue placeholder="Choose a role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="receptionist">Receptionist</SelectItem>
                  <SelectItem value="dentist">Dentist</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">
                {addForm.role === 'dentist' ? 'Sees Today, Schedule, Patients and Reports.' : 'Sees Today, Schedule, Patients and Billing.'}
              </p>
            </div>
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" form="add-user-form" disabled={isSubmitting}>
              {isSubmitting ? 'Adding…' : 'Add user'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="space-y-4 p-4 sm:p-6">
        <section className="rounded-xl border border-border bg-card" aria-labelledby="users-title">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
            <h2 id="users-title" className="font-display text-base font-semibold text-foreground">
              People in this clinic
            </h2>
            <span className={isFull ? 'text-sm font-medium text-foreground' : 'text-sm text-muted-foreground'}>
              {slotsInfo.used} of {slotsInfo.max} places used{isFull ? ' (full)' : ''}
            </span>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                    Loading…
                  </TableCell>
                </TableRow>
              ) : users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                    Only you so far. Add a receptionist or dentist with Add user.
                  </TableCell>
                </TableRow>
              ) : (
                users.map((u) => {
                  const isSelf = Boolean(user?.id && u.user_id === user.id);
                  const canEdit = !isSelf && u.role !== 'admin';
                  return (
                    <TableRow key={u.user_id}>
                      <TableCell>
                        <span className="break-all font-medium text-foreground">{u.email || 'No email'}</span>
                        {isSelf && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">You</span>}
                      </TableCell>
                      <TableCell>
                        {canEdit ? (
                          <Select
                            value={u.role}
                            onValueChange={(v) => {
                              const nextRole = v as Exclude<AppRole, 'super_admin'>;
                              if (nextRole === (u.role as Exclude<AppRole, 'super_admin'>)) return;
                              setRoleChangeState({ open: true, user: u, nextRole });
                            }}
                            disabled={isUpdatingRole}
                          >
                            <SelectTrigger className="w-[160px]" aria-label={`Role of ${u.email || 'this user'}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="receptionist">Receptionist</SelectItem>
                              <SelectItem value="dentist">Dentist</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : (
                          <span className="text-sm text-foreground">{ROLE_LABEL[u.role] || u.role}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {canEdit && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => setRemoveState({ open: true, user: u })}
                          >
                            Remove
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </section>
      </div>
    </div>
  );
}
