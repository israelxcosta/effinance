import { useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { categoryInputSchema, categoryUpdateSchema, type Category, type CategoryType, type IconName } from '@effinance/shared';
import { Sheet } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { IconPicker } from '@/components/ui/icon-picker';
import { ColorPicker } from '@/components/ui/color-picker';
import { CategoryIcon } from '@/components/ui/category-icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { useCategories, useCreateCategory, useMoveSubcategory, useUpdateCategory } from './api';
import { toastError } from '@/lib/notify';
import { WriteGate } from '@/features/auth/permissions';

export interface CategorySheetState {
  open: boolean;
  category?: Category | null;
  parent?: Category | null;
  type: CategoryType;
  /** Prefills the name (e.g. what was typed in the picker's search). */
  name?: string;
}

interface FormValues {
  name: string;
  type: CategoryType;
  icon: IconName;
  color: string;
  archived: boolean;
  /** Chosen in the form when no parent was given: '' creates a top-level category. */
  parentId: string;
}

export function CategorySheet({
  state,
  onOpenChange,
  onCreated,
}: {
  state: CategorySheetState;
  onOpenChange: (o: boolean) => void;
  /** Called with the new category after a successful create (e.g. to select it in a picker). */
  onCreated?: (category: Category) => void;
}) {
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const { category, parent } = state;
  const form = useForm<FormValues>();
  const { register, control, handleSubmit, reset, watch, setError, setValue, formState } = form;

  useEffect(() => {
    if (!state.open) return;
    reset({
      name: category?.name ?? state.name ?? '',
      type: category?.type ?? parent?.type ?? state.type,
      icon: category?.icon ?? parent?.icon ?? 'tag',
      color: category?.color ?? parent?.color ?? (state.type === 'income' ? '#12A150' : '#152B61'),
      archived: category?.archived ?? false,
      parentId: category?.parentId ?? '',
    });
  }, [state.open, category, parent, state.type, state.name, reset]);

  const icon = watch('icon');
  const color = watch('color');
  const name = watch('name');
  const type = watch('type');
  const parentId = watch('parentId');

  // New category without a fixed parent: it may go inside an existing category of the same type.
  const canPickParent = !category && !parent;
  const parents = useCategories({ type: type ?? state.type });
  const parentOptions = canPickParent ? (parents.data ?? []) : [];
  const chosenParent = parentOptions.find((p) => p.id === parentId) ?? null;
  const effectiveParent = parent ?? chosenParent;
  // Editing a subcategory: it may move to another top-level category of the same type.
  const editingSub = Boolean(category?.parentId);
  const moveOptions = editingSub ? (parents.data ?? []).filter((p) => !p.archived || p.id === category?.parentId) : [];
  const move = useMoveSubcategory();

  // A subcategory starts with its parent's look (still editable); switching the type drops the parent.
  const lastParent = useRef<string>('');
  useEffect(() => {
    if (!canPickParent || parentId === lastParent.current) return;
    lastParent.current = parentId ?? '';
    if (chosenParent) {
      setValue('icon', chosenParent.icon);
      setValue('color', chosenParent.color);
    }
  }, [canPickParent, parentId, chosenParent, setValue]);
  useEffect(() => {
    if (canPickParent) setValue('parentId', '');
  }, [type, canPickParent, setValue]);

  const onSubmit = handleSubmit(async (v) => {
    try {
      if (category) {
        const parsed = categoryUpdateSchema.safeParse({ name: v.name, icon: v.icon, color: v.color, archived: v.archived });
        if (!parsed.success) {
          for (const i of parsed.error.issues) setError(String(i.path[0]) as keyof FormValues, { message: i.message });
          return;
        }
        await update.mutateAsync({ id: category.id, input: parsed.data });
        const target = editingSub ? v.parentId : '';
        if (target && target !== category.parentId) {
          await move.mutateAsync({ id: category.id, parentId: target });
          toast.success(`Subcategoria movida para ${moveOptions.find((p) => p.id === target)?.name ?? 'a nova categoria'}`);
        } else toast.success('Categoria atualizada');
      } else {
        const parsed = categoryInputSchema.safeParse({ name: v.name, type: v.type, icon: v.icon, color: v.color, parentId: effectiveParent?.id ?? null });
        if (!parsed.success) {
          for (const i of parsed.error.issues) setError(String(i.path[0]) as keyof FormValues, { message: i.message });
          return;
        }
        const created = await create.mutateAsync(parsed.data);
        toast.success(effectiveParent ? 'Subcategoria criada' : 'Categoria criada');
        onCreated?.(created);
      }
      onOpenChange(false);
    } catch (error) {
      toastError(error);
    }
  });

  const title = category ? (category.parentId ? 'Editar subcategoria' : 'Editar categoria') : effectiveParent ? 'Nova subcategoria' : 'Nova categoria';

  return (
    <Sheet
      open={state.open}
      onOpenChange={onOpenChange}
      title={title}
      description={effectiveParent ? `Dentro de ${effectiveParent.name}` : 'Organize receitas e despesas com ícones e cores'}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <WriteGate>
            <Button onClick={onSubmit} loading={create.isPending || update.isPending || move.isPending} className="min-w-[110px]">Salvar</Button>
          </WriteGate>
        </>
      }
    >
      <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void onSubmit(); }} noValidate>
        <div className="flex items-center gap-3 rounded-lg bg-surface-muted p-4">
          <CategoryIcon icon={icon} color={color} size="lg" />
          <div>
            <p className="text-sm font-semibold">{name || (effectiveParent ? 'Nome da subcategoria' : 'Nome da categoria')}</p>
            <p className="text-xs text-muted">{effectiveParent ? `Subcategoria de ${effectiveParent.name}` : 'Pré-visualização'}</p>
          </div>
        </div>
        {!category && !parent ? (
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <SegmentedControl
                fullWidth
                ariaLabel="Tipo"
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: 'expense', label: 'Despesa', activeClassName: 'bg-danger text-on-semantic shadow-sm' },
                  { value: 'income', label: 'Receita', activeClassName: 'bg-success text-on-semantic shadow-sm' },
                ]}
              />
            )}
          />
        ) : null}
        {canPickParent ? (
          <Field
            label="Categoria pai"
            hint={chosenParent ? `Será criada como subcategoria de ${chosenParent.name}.` : 'Escolha uma categoria para criar uma subcategoria dentro dela.'}
          >
            <Select {...register('parentId')} disabled={parents.isPending}>
              <option value="">Nenhuma (categoria principal)</option>
              {parentOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {editingSub ? (
          <Field label="Categoria principal">
            <Select {...register('parentId')} disabled={parents.isPending}>
              {moveOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Nome" error={formState.errors.name?.message}>
          <Input placeholder={effectiveParent ? 'Ex: Mercado' : 'Ex: Alimentação'} maxLength={60} {...register('name')} />
        </Field>
        <Field label="Cor">
          <Controller control={control} name="color" render={({ field }) => <ColorPicker value={field.value ?? '#152B61'} onChange={field.onChange} />} />
        </Field>
        <Field label="Ícone">
          <Controller control={control} name="icon" render={({ field }) => <IconPicker value={field.value} onChange={field.onChange} color={color} />} />
        </Field>
        {category ? (
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-border p-4">
            <span>
              <span className="block text-sm font-semibold">Arquivada</span>
              <span className="block text-xs text-muted">Some dos formulários, mas mantém o histórico.</span>
            </span>
            <Controller control={control} name="archived" render={({ field }) => <Switch checked={Boolean(field.value)} onCheckedChange={field.onChange} />} />
          </label>
        ) : null}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
