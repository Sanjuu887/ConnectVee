"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
var express_1 = __importDefault(require("express"));
var cors_1 = __importDefault(require("cors"));
var path_1 = __importDefault(require("path"));
var app = (0, express_1.default)();
var PORT = 3001;
// Enable CORS for frontend
app.use((0, cors_1.default)());
// Serve static files
app.use('/dataset', express_1.default.static(path_1.default.join(__dirname, 'dataset')));
// API Endpoint for mapping
app.get('/api/mapping', function (req, res) {
    var mappingPath = path_1.default.join(__dirname, 'signMapping.json');
    res.sendFile(mappingPath);
});
// Start server
app.listen(PORT, function () {
    console.log("Server running at http://localhost:".concat(PORT));
    console.log("- Serving dataset at /dataset");
    console.log("- API available at /api/mapping");
});
