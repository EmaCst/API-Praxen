"use strict";

/**
 * Roles belong to the account. Permissions are resolved from the current
 * database role on every authenticated request; tenant membership is checked
 * separately and never comes from JWT claims.
 */
const ROLES = Object.freeze({
  ATHLETE: "athlete",
  ADMIN: "admin",
  SUPERADMIN: "superadmin",
});

const PERMISSIONS = Object.freeze({
  RESULTS_OWN_READ: "results:own:read",
  RESULTS_OWN_WRITE: "results:own:write",
  RESULTS_ALL_READ: "results:all:read",
  RESULTS_FEDERATION_READ: "results:federation:read",
  RESULTS_ATHLETE_READ: "results:athlete:read",
  ATHLETES_LIST: "athletes:list",
  FEDERATIONS_LIST: "federations:list",
  ADMINS_MANAGE: "admins:manage",
  ADMINS_AUDIT_READ: "admins:audit:read",
  GROUPS_READ: "groups:read",
  GROUPS_MANAGE: "groups:manage",
  USERS_MANAGE: "users:manage",
  ASSOCIATION_INVITATIONS_MANAGE: "association-invitations:manage",
  ASSOCIATIONS_READ: "associations:read",
  ASSOCIATIONS_MANAGE: "associations:manage",
  ASSOCIATION_CONTEXT_MANAGE: "association-context:manage",
  ASSOCIATION_ADMIN_REQUESTS_REVIEW: "association-admin-requests:review",
  TRAINING_READ: "training:read",
  TRAINING_MANAGE: "training:manage",
  ANNOUNCEMENTS_READ: "announcements:read",
  ANNOUNCEMENTS_MANAGE: "announcements:manage",
});

const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.ATHLETE]: Object.freeze([
    PERMISSIONS.RESULTS_OWN_READ,
    PERMISSIONS.RESULTS_OWN_WRITE,
    PERMISSIONS.TRAINING_READ,
    PERMISSIONS.ANNOUNCEMENTS_READ,
  ]),
  [ROLES.ADMIN]: Object.freeze([
    PERMISSIONS.RESULTS_ALL_READ,
    PERMISSIONS.RESULTS_FEDERATION_READ,
    PERMISSIONS.RESULTS_ATHLETE_READ,
    PERMISSIONS.ATHLETES_LIST,
    PERMISSIONS.FEDERATIONS_LIST,
    PERMISSIONS.GROUPS_READ,
    PERMISSIONS.GROUPS_MANAGE,
    PERMISSIONS.TRAINING_READ,
    PERMISSIONS.TRAINING_MANAGE,
    PERMISSIONS.ANNOUNCEMENTS_READ,
    PERMISSIONS.ANNOUNCEMENTS_MANAGE,
    PERMISSIONS.ASSOCIATION_INVITATIONS_MANAGE,
    PERMISSIONS.ASSOCIATIONS_READ,
    PERMISSIONS.ASSOCIATION_CONTEXT_MANAGE,
    PERMISSIONS.ASSOCIATION_ADMIN_REQUESTS_REVIEW,
  ]),
  [ROLES.SUPERADMIN]: Object.freeze([
    PERMISSIONS.RESULTS_ALL_READ,
    PERMISSIONS.RESULTS_FEDERATION_READ,
    PERMISSIONS.RESULTS_ATHLETE_READ,
    PERMISSIONS.ATHLETES_LIST,
    PERMISSIONS.FEDERATIONS_LIST,
    PERMISSIONS.ADMINS_MANAGE,
    PERMISSIONS.ADMINS_AUDIT_READ,
    PERMISSIONS.GROUPS_READ,
    PERMISSIONS.GROUPS_MANAGE,
    PERMISSIONS.TRAINING_READ,
    PERMISSIONS.TRAINING_MANAGE,
    PERMISSIONS.ANNOUNCEMENTS_READ,
    PERMISSIONS.ANNOUNCEMENTS_MANAGE,
    PERMISSIONS.USERS_MANAGE,
    PERMISSIONS.ASSOCIATION_INVITATIONS_MANAGE,
    PERMISSIONS.ASSOCIATIONS_READ,
    PERMISSIONS.ASSOCIATIONS_MANAGE,
    PERMISSIONS.ASSOCIATION_CONTEXT_MANAGE,
    PERMISSIONS.ASSOCIATION_ADMIN_REQUESTS_REVIEW,
  ]),
});

function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] || [];
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.auth || !req.auth.permissions.includes(permission)) {
      return res.status(403).json({ message: "No tienes permisos para esta operación." });
    }
    return next();
  };
}

module.exports = { ROLES, PERMISSIONS, ROLE_PERMISSIONS, permissionsFor, requirePermission };
