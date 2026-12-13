const path = require('path');
const express = require('express');
const session = require('express-session');
const { initDatabase } = require('./config/initDb');

const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const programRoutes = require('./routes/programRoutes');
const supervisorRoutes = require('./routes/supervisorRoutes');

const app = express();
const PORT = Number(process.env.PORT || 3000);

// View Engine Setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'rp-musanze-fyp-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 4 }, // 4 hours
  })
);

// Share user session and flash messages with every EJS view
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  res.locals.flash = req.session.flash || null;
  res.locals.currentPath = req.path;
  delete req.session.flash;
  next();
});

// Application Routes
app.use('/', authRoutes);
app.use('/student', studentRoutes);
app.use('/program', programRoutes);
app.use('/supervisor', supervisorRoutes);

// 404 Handler
app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Page Not Found',
    statusCode: 404,
    message: 'The page you requested could not be found.',
  });
});

// Global Error Handler (including helpful MySQL offline message)
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  const isDbConnectionError = err && (err.code === 'ECONNREFUSED' || err.code === 'ER_ACCESS_DENIED_ERROR' || err.code === 'ER_BAD_DB_ERROR');
  const message = isDbConnectionError
    ? 'Could not connect to the MySQL "FYP" database. Please make sure MySQL is started in XAMPP Control Panel and restart the server.'
    : err.message || 'An unexpected error occurred.';

  res.status(500).render('error', {
    title: 'Application Error',
    statusCode: 500,
    message,
  });
});

// Start Server after attempting automatic DB initialization
async function startServer() {
  try {
    await initDatabase();
    console.log('Database "FYP" verified and ready.');
  } catch (err) {
    console.warn('Warning: Could not auto-initialize MySQL "FYP" database on startup:', err.message);
    console.warn('Start MySQL in XAMPP and restart this server, or import database/fyp.sql manually.');
  }

  app.listen(PORT, () => {
    console.log(`RP Musanze FYP Portal running at http://localhost:${PORT}`);
  });
}

startServer();
