import React from 'react';
import { useAuth } from '../../context/AuthContext';

interface PermissionGateProps {
  permission?: string;
  anyOf?: string[];
  allOf?: string[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Renders children only if the authenticated user holds the required dynamic permission(s).
 */
export const PermissionGate: React.FC<PermissionGateProps> = ({
  permission,
  anyOf,
  allOf,
  fallback = null,
  children,
}) => {
  const { hasPermission, hasAnyPermission } = useAuth();

  let allowed = true;
  if (permission) {
    allowed = hasPermission(permission);
  } else if (anyOf && anyOf.length > 0) {
    allowed = hasAnyPermission(anyOf);
  } else if (allOf && allOf.length > 0) {
    allowed = allOf.every((p) => hasPermission(p));
  }

  return allowed ? <>{children}</> : <>{fallback}</>;
};

export const usePermission = () => {
  const { hasPermission, hasAnyPermission, permissionsLoaded, dynamicPermissions, dataScope } = useAuth();
  return {
    can: hasPermission,
    canAny: hasAnyPermission,
    permissionsLoaded,
    permissions: dynamicPermissions,
    dataScope,
  };
};
