@echo off
echo ========================================
echo   NLP自然语言理解系统 - 启动脚本
echo ========================================
echo.

cd /d "%~dp0"

echo [1/3] 检查Python环境...
python --version >nul 2>&1
if errorlevel 1 (
    echo [错误] 未找到Python，请先安装Python 3.8+
    pause
    exit /b 1
)
echo [OK] Python已就绪

echo.
echo [2/3] 安装依赖包...
pip install -r backend\requirements.txt -q
if errorlevel 1 (
    echo [警告] 部分依赖安装可能失败，请手动运行: pip install -r backend\requirements.txt
)
echo [OK] 依赖安装完成

echo.
echo [3/3] 启动后端服务器...
echo.
echo ========================================
echo   服务器启动中...
echo   访问地址: http://localhost:5000
echo   前端页面: frontend\index.html
echo ========================================
echo.

cd backend
python app.py
