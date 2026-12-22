import { PermissionCatalogNode } from '../../../api/rbac';

export type SelectionState = 'checked' | 'unchecked' | 'indeterminate';

export interface ScreenNode {
  screenCode: string;
  screenLabel: string;
  actions: Record<string, PermissionCatalogNode>;
  allNodes: PermissionCatalogNode[];
  allCodes: string[];
}

export interface SubmoduleNode {
  submoduleCode: string;
  submoduleLabel: string;
  screens: ScreenNode[];
  allCodes: string[];
}

export interface ModuleNode {
  moduleCode: string;
  moduleLabel: string;
  submodules: SubmoduleNode[];
  allCodes: string[];
}

export const CORE_ACTION_COLUMNS: Array<{ key: string; label: string }> = [
  { key: 'view', label: 'View' },
  { key: 'create', label: 'Add' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
];

export function formatCodeLabel(code: string): string {
  if (!code) return '';
  return code
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function isSensitivePermission(code: string, actionCode?: string): boolean {
  const action = (actionCode || code.split('.').pop() || '').toLowerCase();
  if (
    ['delete', 'approve', 'reject', 'reverse', 'cancel', 'pay', 'override', 'restore', 'unlock', 'activate'].includes(
      action,
    )
  ) {
    return true;
  }
  const lower = code.toLowerCase();
  return lower.startsWith('users.rbac.') || lower.startsWith('settings.system.');
}

export function getSelectionState(codes: string[], selected: Set<string>): SelectionState {
  if (codes.length === 0) return 'unchecked';
  let hit = 0;
  for (const c of codes) {
    if (selected.has(c)) hit++;
  }
  if (hit === 0) return 'unchecked';
  if (hit === codes.length) return 'checked';
  return 'indeterminate';
}

export function buildPermissionTree(catalog: PermissionCatalogNode[]): ModuleNode[] {
  const modMap = new Map<string, Map<string, Map<string, PermissionCatalogNode[]>>>();

  for (const node of catalog) {
    let subMap = modMap.get(node.moduleCode);
    if (!subMap) {
      subMap = new Map();
      modMap.set(node.moduleCode, subMap);
    }
    let scrMap = subMap.get(node.submoduleCode);
    if (!scrMap) {
      scrMap = new Map();
      subMap.set(node.submoduleCode, scrMap);
    }
    let list = scrMap.get(node.screenCode);
    if (!list) {
      list = [];
      scrMap.set(node.screenCode, list);
    }
    list.push(node);
  }

  const modules: ModuleNode[] = [];
  for (const [moduleCode, subMap] of modMap.entries()) {
    const submodules: SubmoduleNode[] = [];
    const modCodes: string[] = [];

    for (const [submoduleCode, scrMap] of subMap.entries()) {
      const screens: ScreenNode[] = [];
      const subCodes: string[] = [];

      for (const [screenCode, nodes] of scrMap.entries()) {
        const actions: Record<string, PermissionCatalogNode> = {};
        const scrCodes: string[] = [];
        for (const n of nodes) {
          actions[n.actionCode] = n;
          scrCodes.push(n.permissionCode);
        }
        subCodes.push(...scrCodes);
        screens.push({
          screenCode,
          screenLabel: formatCodeLabel(screenCode),
          actions,
          allNodes: nodes,
          allCodes: scrCodes,
        });
      }

      modCodes.push(...subCodes);
      submodules.push({
        submoduleCode,
        submoduleLabel: formatCodeLabel(submoduleCode),
        screens,
        allCodes: subCodes,
      });
    }

    modules.push({
      moduleCode,
      moduleLabel: formatCodeLabel(moduleCode),
      submodules,
      allCodes: modCodes,
    });
  }

  return modules;
}
