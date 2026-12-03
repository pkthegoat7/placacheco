; O padrão do Tauri instala em %LOCALAPPDATA%\CRM Placas Kanban, a mesma pasta onde ficam os dados
; (data\). O programa vai para %LOCALAPPDATA%\Programs: instalar, atualizar e desinstalar nunca
; encostam nos dados. Pasta escolhida pela pessoa (ou por /D=) é respeitada.
; Aqui ainda não existe ${PRODUCTNAME}, por isso o nome por extenso na função.

; Com janela: ajusta antes de a tela mostrar a pasta.
!define MUI_CUSTOMFUNCTION_GUIINIT PastaDoPrograma
Function PastaDoPrograma
  ${If} $INSTDIR == "$LOCALAPPDATA\CRM Placas Kanban"
    StrCpy $INSTDIR "$LOCALAPPDATA\Programs\CRM Placas Kanban"
  ${EndIf}
FunctionEnd

; Instalação silenciosa (/S) não passa pela função acima.
!macro NSIS_HOOK_PREINSTALL
  ${If} $INSTDIR == "$LOCALAPPDATA\${PRODUCTNAME}"
    StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${PRODUCTNAME}"
    SetOutPath $INSTDIR
    RMDir "$LOCALAPPDATA\${PRODUCTNAME}" ; só se estiver vazia
  ${EndIf}
!macroend
