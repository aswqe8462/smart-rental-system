const app = require('./app');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`🚀 智慧租屋管理系統後端伺服器已啟動`);
  console.log(`📡 連線位址: http://localhost:${PORT}`);
  console.log(`🛡️  API 前綴: http://localhost:${PORT}/api/v1`);
  console.log(`===============================================`);
});

