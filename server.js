const express = require('express');
const Redis = require('ioredis');
const createLimiter = require('./rateLimiter');
const path = require('path');

const app = express();
const redis = new Redis();
const PORT = 3000;

// Enable CORS for frontend
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    if (req.method === 'OPTIONS') {
        res.sendStatus(200);
    } else {
        next();
    }
});

// Serve static files
app.use(express.static(path.join(__dirname)));

app.set('trust proxy', true)

// Root route - serve the dashboard
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// API info route
app.get('/api', (req, res) => {
    res.json({ 
        message: 'Rate Limiter API Server',
        endpoints: {
            login: 'POST /auth/login',
            weather: 'GET /api/v1/public/weather',
            analytics: 'GET /api/v1/pro/analytics',
            unlimited: 'GET /api/unlimimted',
            dashboard: 'GET /dashboard/data'
        }
    });
});

// Rate limiter configurations

//Login limiter
const loginLimiter = createLimiter({
    capacity: 5,
    refillRate: 5 / 60,
});

//Public API limiter
const publicApiLimiter = createLimiter({
    capacity: 50,
    refillRate: 50 / 3600,
});

//ProApiLimiter
const proApiLimiter = createLimiter({
    capacity: 200,
    refillRate: 200 / 3600,
});


//API Routes

app.post('/auth/login', loginLimiter, (req, res) => {
    res.json({ status: 'success', message: 'Login successful' });
});

app.get('/api/v1/public/weather', publicApiLimiter, (req, res) => {
    res.json({ location: 'Los Angeles', temp: '75F' });
});

app.get('/api/v1/pro/analytics', proApiLimiter, (req, res) => {
    res.json({ data: [120, 230, 180, 210, 300] });
});

app.get('/api/unlimimted', (req, res) => {
    res.json({ message: 'This data is not rate-limited' });
});



//Dashboard endpoints

app.get('/dashboard/data', async (req, res) => {
    try {
        const keys = await redis.keys('rate-limit:*');
        if (keys.length === 0) {
            return res.json([]);
        }

        const pipeline = redis.pipeline();
        keys.forEach(key => pipeline.hgetall(key));
        const results = await pipeline.exec();

        const dashboardData = results.map(([err, data], index) => {
            if (err || !data) return null;
            const keyParts = keys[index].split(':');
            return {
                endpoint: keyParts[1],
                ip: keyParts[2],
                tokens: parseFloat(data.tokens).toFixed(2),
                lastRefillTime: new Date(parseInt(data.lastRefillTime, 10) * 1000).toLocaleTimeString()
            };
        }).filter(Boolean);

        res.json(dashboardData);
    } catch (error) {
        console.error('Error fetching dashboard data:', error);
        res.status(500).json({ error: 'could not fetch from redis' });
    }
});


app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});