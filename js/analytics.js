// Vercel Web Analytics initialization
import { inject } from './vercel-analytics.js';

// Initialize Vercel Analytics
// In development, events are logged to console
// In production on Vercel, events are sent to analytics
inject({ mode: 'auto' });
