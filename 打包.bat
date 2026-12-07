@echo off
chcp 936 >nul
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 goto :no_node

if not exist "node_modules\" goto :need_install
goto :pack

:need_install
echo [INFO] 首次打包，正在安装依赖...
call npm install
if errorlevel 1 goto :install_fail

:pack
echo [INFO] 正在打包 Windows 桌面版，请稍候...
call npm run desktop:pack
if errorlevel 1 goto :pack_fail
echo.
echo 打包完成。把这个文件发给别人即可：
echo   release\EbifightClub-TOP8.exe
echo 对方双击就能用，不需要安装 Node.js。
echo 存档和素材缓存会写在 exe 旁边的 TOP8-data 文件夹。
echo.
pause
exit /b 0

:no_node
echo [ERROR] 没有找到 Node.js。
echo 打包的这台电脑需要先安装 Node.js：https://nodejs.org/
echo 收到 exe 的人不用安装。
pause
exit /b 1

:install_fail
echo [ERROR] npm install 失败。
pause
exit /b 1

:pack_fail
echo [ERROR] 打包失败。
pause
exit /b 1
