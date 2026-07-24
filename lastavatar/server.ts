import express from 'express';
import cors from 'cors';
import path from 'path';

const app = express();
const PORT = 3001;

// Enable CORS for frontend
app.use(cors());

// Serve static files
app.use('/dataset', express.static(path.join(__dirname, 'dataset')));

// API Endpoint for mapping
app.get('/api/mapping', (req, res) => {
    const mappingPath = path.join(__dirname, 'signMapping.json');
    res.sendFile(mappingPath);
});

// Start server
app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
    console.log(`- Serving dataset at /dataset`);
    console.log(`- API available at /api/mapping`);
});
