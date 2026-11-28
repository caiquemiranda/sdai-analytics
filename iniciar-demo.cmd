@echo off
rem Inicia o IBSystems SDAI em modo demonstracao: banco separado (db\demo.sqlite)
rem com o log de exemplo "Planta Demo". O banco real nao e usado.
rem Duplo clique neste arquivo. Para encerrar: Ctrl+C ou feche esta janela.
call "%~dp0iniciar.cmd" --demo %*
