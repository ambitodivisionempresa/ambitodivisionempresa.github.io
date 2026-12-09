@echo off
rem Lo ejecuta el Programador de tareas de Windows todos los dias a las 8.
cd /d "%~dp0.."
node "%~dp0actualizar-precios.js"
