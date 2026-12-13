import express from 'express';
import app from './index.js';

app.use(express.static(new URL('../public/', import.meta.url).pathname));
const port = Number(process.env.PORT || 3001);
app.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`PageBrief listening on http://localhost:${port}`));
