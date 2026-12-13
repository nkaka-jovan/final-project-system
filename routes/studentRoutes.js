const express = require('express');
const { pool, getOptionsWithDepartments } = require('../config/db');
const { requireRole } = require('../middleware/auth');
const { uploadProjectFiles } = require('../middleware/upload');
const { findSimilarProjects } = require('../utils/similarity');

const router = express.Router();

// Protect all student routes
router.use(requireRole('Student'));

/**
 * Helper to generate a clean unique ProjectCode like FYP-2026-004
 */
async function generateProjectCode() {
  const year = new Date().getFullYear();
  const [rows] = await pool.query(
    'SELECT ProjectCode FROM Project WHERE ProjectCode LIKE ? ORDER BY ProjectCode DESC LIMIT 1',
    [`FYP-${year}-%`]
  );
  if (rows.length === 0) return `FYP-${year}-001`;
  const lastNum = parseInt(rows[0].ProjectCode.split('-')[2], 10) || 0;
  return `FYP-${year}-${String(lastNum + 1).padStart(3, '0')}`;
}

// Student Dashboard
router.get('/dashboard', async (req, res, next) => {
  try {
    const regNo = req.session.user.id;

    const [projects] = await pool.query(
      `SELECT p.*, o.OptionName, d.DepartmentName,
              sup.SupervisorFirstName, sup.SupervisorLastName, sup.SupervisorEmail, sup.SupervisorPhoneNumber
       FROM Project p
       LEFT JOIN \`Option\` o ON p.OptionCode = o.OptionCode
       LEFT JOIN Department d ON d.OptionCode = o.OptionCode
       LEFT JOIN Supervisor sup ON p.SupervisorEmail = sup.SupervisorEmail
       WHERE p.StudentRegNumber = ?
       ORDER BY p.CreatedAt DESC`,
      [regNo]
    );

    const summary = {
      total: projects.length,
      pending: projects.filter((p) => p.ProjectStatus === 'Pending').length,
      approved: projects.filter((p) => p.ProjectStatus === 'Approved').length,
      completed: projects.filter((p) => p.ProjectStatus === 'Completed').length,
    };

    res.render('student/dashboard', {
      title: 'Student Dashboard | RP FYP Portal',
      projects,
      summary,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Queries Approved, Completed, and Pending projects matching keyword and optional OptionCode.
 */
async function searchProjects(query = '', optionFilter = '') {
  let sql = `
    SELECT p.*, o.OptionName, d.DepartmentName,
           s.StudentFirstName, s.StudentLastName, s.StudentRegNumber,
           sup.SupervisorFirstName, sup.SupervisorLastName
    FROM Project p
    LEFT JOIN \`Option\` o ON p.OptionCode = o.OptionCode
    LEFT JOIN Department d ON d.OptionCode = o.OptionCode
    LEFT JOIN Student s ON p.StudentRegNumber = s.StudentRegNumber
    LEFT JOIN Supervisor sup ON p.SupervisorEmail = sup.SupervisorEmail
    WHERE p.ProjectStatus IN ('Approved', 'Completed', 'Pending')
  `;
  const params = [];

  if (query) {
    sql += ` AND (
      p.ProjectName LIKE ? OR
      p.ProjectProblems LIKE ? OR
      p.ProjectSolutions LIKE ? OR
      p.ProjectAbstract LIKE ? OR
      p.ProjectCode LIKE ?
    )`;
    const like = `%${query}%`;
    params.push(like, like, like, like, like);
  }

  if (optionFilter) {
    sql += ' AND p.OptionCode = ?';
    params.push(optionFilter);
  }

  sql += ' ORDER BY p.UpdatedAt DESC';

  const [projects] = await pool.query(sql, params);
  return projects;
}

// Search Done / Existing Projects (Anti-Cloning Check)
router.get('/search', async (req, res, next) => {
  try {
    const query = (req.query.q || '').trim();
    const optionFilter = (req.query.option || '').trim();

    const options = await getOptionsWithDepartments();
    const projects = await searchProjects(query, optionFilter);

    res.render('student/search', {
      title: 'Search Projects | RP FYP Portal',
      projects,
      options,
      query,
      optionFilter,
    });
  } catch (err) {
    next(err);
  }
});

// JSON API for Automatic / Live Project Search
router.get('/api/search', async (req, res, next) => {
  try {
    const query = (req.query.q || '').trim();
    const optionFilter = (req.query.option || '').trim();
    const projects = await searchProjects(query, optionFilter);

    res.json({ projects, query, optionFilter });
  } catch (err) {
    next(err);
  }
});

// JSON API for Live Similarity / Duplicate Check while typing a proposal
router.get('/api/check-similarity', async (req, res, next) => {
  try {
    const text = (req.query.text || '').trim();
    const exclude = (req.query.exclude || '').trim();
    if (!text) return res.json({ matches: [] });

    const [allProjects] = await pool.query(`
      SELECT p.ProjectCode, p.ProjectName, p.ProjectProblems, p.ProjectSolutions, p.ProjectStatus, o.OptionName
      FROM Project p
      LEFT JOIN \`Option\` o ON p.OptionCode = o.OptionCode
    `);

    const matches = findSimilarProjects(text, allProjects, exclude || null);
    res.json({ matches });
  } catch (err) {
    next(err);
  }
});

// Submit New Project Proposal Form
router.get('/projects/new', async (req, res, next) => {
  try {
    const options = await getOptionsWithDepartments();
    const suggestedCode = await generateProjectCode();

    res.render('student/submit', {
      title: 'Submit Project Proposal | RP FYP Portal',
      options,
      suggestedCode,
      formData: { OptionCode: req.session.user.optionCode || '' },
      similarMatches: [],
    });
  } catch (err) {
    next(err);
  }
});

// Handle Project Proposal Submission
router.post(
  '/projects/new',
  uploadProjectFiles.fields([
    { name: 'DissertationFile', maxCount: 1 },
    { name: 'SourceCodeFile', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const regNo = req.session.user.id;
      const {
        ProjectCode,
        ProjectName,
        OptionCode,
        ProjectProblems,
        ProjectSolutions,
        ProjectAbstract,
        ProjectDissertationUrl,
        ProjectSourceCodesUrl,
        confirmUnique,
      } = req.body;

      const code = (ProjectCode || (await generateProjectCode())).trim().toUpperCase();
      const name = (ProjectName || '').trim();
      const problems = (ProjectProblems || '').trim();
      const solutions = (ProjectSolutions || '').trim();
      const abstractText = (ProjectAbstract || '').trim();

      const options = await getOptionsWithDepartments();

      const renderFormError = (message, similarMatches = []) =>
        res.status(400).render('student/submit', {
          title: 'Submit Project Proposal | RP FYP Portal',
          options,
          suggestedCode: code,
          formData: req.body,
          inlineError: message,
          similarMatches,
        });

      if (!code || !name || !OptionCode || !problems || !solutions || !abstractText) {
        return renderFormError('Please fill in all required proposal fields.');
      }

      const [existingCode] = await pool.query('SELECT ProjectCode FROM Project WHERE ProjectCode = ?', [code]);
      if (existingCode.length > 0) {
        return renderFormError(`Project Code "${code}" already exists. Please use a different code.`);
      }

      // Anti-cloning check against existing projects
      const [allProjects] = await pool.query(`
        SELECT p.ProjectCode, p.ProjectName, p.ProjectProblems, p.ProjectSolutions, p.ProjectStatus, o.OptionName
        FROM Project p
        LEFT JOIN \`Option\` o ON p.OptionCode = o.OptionCode
      `);
      const similarMatches = findSimilarProjects(`${name} ${problems} ${solutions}`, allProjects);

      if (similarMatches.length > 0 && similarMatches[0].similarityScore >= 60 && confirmUnique !== 'yes') {
        return renderFormError(
          'A very similar project already exists! Review the matches below, and if your approach is genuinely different, tick the originality confirmation box to proceed.',
          similarMatches
        );
      }

      const dissertationPath = req.files?.DissertationFile?.[0]
        ? `/uploads/${req.files.DissertationFile[0].filename}`
        : (ProjectDissertationUrl || '').trim() || null;

      const sourceCodesPath = req.files?.SourceCodeFile?.[0]
        ? `/uploads/${req.files.SourceCodeFile[0].filename}`
        : (ProjectSourceCodesUrl || '').trim() || null;

      await pool.query(
        `INSERT INTO Project
         (ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, ProjectDissertation, ProjectSourceCodes, OptionCode, StudentRegNumber, ProjectStatus)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
        [code, name, problems, solutions, abstractText, dissertationPath, sourceCodesPath, OptionCode, regNo]
      );

      req.session.flash = {
        type: 'success',
        message: `Proposal "${name}" (${code}) was submitted to your Program for review!`,
      };
      res.redirect('/student/dashboard');
    } catch (err) {
      next(err);
    }
  }
);

// View Single Project Details & Supervisor Interaction
router.get('/projects/:code', async (req, res, next) => {
  try {
    const regNo = req.session.user.id;
    const projectCode = req.params.code;

    const [rows] = await pool.query(
      `SELECT p.*, o.OptionName, d.DepartmentName,
              sup.SupervisorFirstName, sup.SupervisorLastName, sup.SupervisorPhoneNumber
       FROM Project p
       LEFT JOIN \`Option\` o ON p.OptionCode = o.OptionCode
       LEFT JOIN Department d ON d.OptionCode = o.OptionCode
       LEFT JOIN Supervisor sup ON p.SupervisorEmail = sup.SupervisorEmail
       WHERE p.ProjectCode = ? AND p.StudentRegNumber = ?`,
      [projectCode, regNo]
    );

    if (rows.length === 0) {
      req.session.flash = { type: 'danger', message: 'Project not found.' };
      return res.redirect('/student/dashboard');
    }

    const [interactions] = await pool.query(
      'SELECT * FROM ProjectInteraction WHERE ProjectCode = ? ORDER BY CreatedAt ASC',
      [projectCode]
    );

    res.render('student/project-detail', {
      title: `${rows[0].ProjectName} | RP FYP Portal`,
      project: rows[0],
      interactions,
    });
  } catch (err) {
    next(err);
  }
});

// Edit Project Form (ONLY allowed before approval - Status === 'Pending')
router.get('/projects/:code/edit', async (req, res, next) => {
  try {
    const regNo = req.session.user.id;
    const projectCode = req.params.code;

    const [rows] = await pool.query(
      'SELECT * FROM Project WHERE ProjectCode = ? AND StudentRegNumber = ?',
      [projectCode, regNo]
    );

    if (rows.length === 0) {
      req.session.flash = { type: 'danger', message: 'Project not found.' };
      return res.redirect('/student/dashboard');
    }

    if (rows[0].ProjectStatus !== 'Pending') {
      req.session.flash = {
        type: 'warning',
        message: 'Projects can only be modified before Program approval.',
      };
      return res.redirect(`/student/projects/${projectCode}`);
    }

    const options = await getOptionsWithDepartments();

    res.render('student/edit', {
      title: `Edit ${rows[0].ProjectCode} | RP FYP Portal`,
      project: rows[0],
      options,
    });
  } catch (err) {
    next(err);
  }
});

// Update Project (ONLY allowed before approval)
router.post(
  '/projects/:code/edit',
  uploadProjectFiles.fields([
    { name: 'DissertationFile', maxCount: 1 },
    { name: 'SourceCodeFile', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const regNo = req.session.user.id;
      const projectCode = req.params.code;

      const [rows] = await pool.query(
        'SELECT * FROM Project WHERE ProjectCode = ? AND StudentRegNumber = ?',
        [projectCode, regNo]
      );

      if (rows.length === 0) {
        req.session.flash = { type: 'danger', message: 'Project not found.' };
        return res.redirect('/student/dashboard');
      }

      if (rows[0].ProjectStatus !== 'Pending') {
        req.session.flash = {
          type: 'warning',
          message: 'Modification blocked: this project has already been reviewed/approved.',
        };
        return res.redirect(`/student/projects/${projectCode}`);
      }

      const {
        ProjectName,
        OptionCode,
        ProjectProblems,
        ProjectSolutions,
        ProjectAbstract,
        ProjectDissertationUrl,
        ProjectSourceCodesUrl,
      } = req.body;

      const dissertation = req.files?.DissertationFile?.[0]
        ? `/uploads/${req.files.DissertationFile[0].filename}`
        : (ProjectDissertationUrl || '').trim() || rows[0].ProjectDissertation;

      const sourceCodes = req.files?.SourceCodeFile?.[0]
        ? `/uploads/${req.files.SourceCodeFile[0].filename}`
        : (ProjectSourceCodesUrl || '').trim() || rows[0].ProjectSourceCodes;

      await pool.query(
        `UPDATE Project
         SET ProjectName = ?, OptionCode = ?, ProjectProblems = ?, ProjectSolutions = ?,
             ProjectAbstract = ?, ProjectDissertation = ?, ProjectSourceCodes = ?
         WHERE ProjectCode = ? AND StudentRegNumber = ? AND ProjectStatus = 'Pending'`,
        [
          (ProjectName || '').trim(),
          OptionCode,
          (ProjectProblems || '').trim(),
          (ProjectSolutions || '').trim(),
          (ProjectAbstract || '').trim(),
          dissertation,
          sourceCodes,
          projectCode,
          regNo,
        ]
      );

      req.session.flash = { type: 'success', message: 'Project proposal updated successfully.' };
      res.redirect(`/student/projects/${projectCode}`);
    } catch (err) {
      next(err);
    }
  }
);

// Delete Project (ONLY allowed before approval)
router.post('/projects/:code/delete', async (req, res, next) => {
  try {
    const regNo = req.session.user.id;
    const projectCode = req.params.code;

    const [rows] = await pool.query(
      'SELECT ProjectStatus FROM Project WHERE ProjectCode = ? AND StudentRegNumber = ?',
      [projectCode, regNo]
    );

    if (rows.length === 0) {
      req.session.flash = { type: 'danger', message: 'Project not found.' };
      return res.redirect('/student/dashboard');
    }

    if (rows[0].ProjectStatus !== 'Pending') {
      req.session.flash = {
        type: 'warning',
        message: 'You cannot delete a project after it has been approved or reviewed.',
      };
      return res.redirect('/student/dashboard');
    }

    await pool.query(
      "DELETE FROM Project WHERE ProjectCode = ? AND StudentRegNumber = ? AND ProjectStatus = 'Pending'",
      [projectCode, regNo]
    );

    req.session.flash = { type: 'success', message: `Project ${projectCode} deleted.` };
    res.redirect('/student/dashboard');
  } catch (err) {
    next(err);
  }
});

// Upload Final Deliverables (Dissertation Book & Source Codes) for Approved/Completed projects
router.post(
  '/projects/:code/deliverables',
  uploadProjectFiles.fields([
    { name: 'DissertationFile', maxCount: 1 },
    { name: 'SourceCodeFile', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const regNo = req.session.user.id;
      const projectCode = req.params.code;

      const [rows] = await pool.query(
        'SELECT * FROM Project WHERE ProjectCode = ? AND StudentRegNumber = ?',
        [projectCode, regNo]
      );

      if (rows.length === 0) {
        req.session.flash = { type: 'danger', message: 'Project not found.' };
        return res.redirect('/student/dashboard');
      }

      const dissertation = req.files?.DissertationFile?.[0]
        ? `/uploads/${req.files.DissertationFile[0].filename}`
        : (req.body.ProjectDissertationUrl || '').trim() || rows[0].ProjectDissertation;

      const sourceCodes = req.files?.SourceCodeFile?.[0]
        ? `/uploads/${req.files.SourceCodeFile[0].filename}`
        : (req.body.ProjectSourceCodesUrl || '').trim() || rows[0].ProjectSourceCodes;

      await pool.query(
        'UPDATE Project SET ProjectDissertation = ?, ProjectSourceCodes = ? WHERE ProjectCode = ? AND StudentRegNumber = ?',
        [dissertation, sourceCodes, projectCode, regNo]
      );

      req.session.flash = {
        type: 'success',
        message: 'Dissertation and source code deliverables saved successfully.',
      };
      res.redirect(`/student/projects/${projectCode}`);
    } catch (err) {
      next(err);
    }
  }
);

// Student sends interaction message to assigned Supervisor
router.post('/projects/:code/interact', async (req, res, next) => {
  try {
    const regNo = req.session.user.id;
    const projectCode = req.params.code;
    const message = (req.body.Message || '').trim();

    if (!message) {
      req.session.flash = { type: 'warning', message: 'Please write a message before sending.' };
      return res.redirect(`/student/projects/${projectCode}`);
    }

    const [rows] = await pool.query(
      'SELECT ProjectCode FROM Project WHERE ProjectCode = ? AND StudentRegNumber = ?',
      [projectCode, regNo]
    );

    if (rows.length === 0) {
      req.session.flash = { type: 'danger', message: 'Project not found.' };
      return res.redirect('/student/dashboard');
    }

    await pool.query(
      `INSERT INTO ProjectInteraction (ProjectCode, SenderRole, SenderId, SenderName, Message)
       VALUES (?, 'Student', ?, ?, ?)`,
      [projectCode, regNo, req.session.user.name, message]
    );

    req.session.flash = { type: 'success', message: 'Message sent to your supervisor.' };
    res.redirect(`/student/projects/${projectCode}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
