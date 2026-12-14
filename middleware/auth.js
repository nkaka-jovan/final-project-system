/**
 * Role-based route protection middleware.
 * Supports: 'Student', 'Supervisor', and 'HOD' (or legacy 'Program')
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      req.session.flash = {
        type: 'warning',
        message: 'Please log in to continue.',
      };
      return res.redirect('/login');
    }

    if (!allowedRoles.includes(req.session.user.role)) {
      req.session.flash = {
        type: 'danger',
        message: 'You do not have permission to access that section.',
      };
      return res.redirect('/');
    }

    return next();
  };
}

module.exports = { requireRole };
