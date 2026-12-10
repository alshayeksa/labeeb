; The agent command sits beside the browser: a console program that AI agents run to
; drive Labeeb (see src/agent_main.rs). It is built next to the main program.
!macro NSIS_HOOK_POSTINSTALL
  SetOutPath $INSTDIR
  File "/oname=labeeb-agent.exe" "${MAINBINARYSRCPATH}\..\labeeb-agent.exe"
!macroend

; Labeeb registers itself as a browser for the current user only when the person asks
; for it in Settings. Uninstalling removes that registration, so Windows does not keep
; offering a browser that is no longer there. An update runs this uninstaller too, and
; must leave the person's choice of default browser alone.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --unregister-browser'
  ${EndIf}
  Delete "$INSTDIR\labeeb-agent.exe"
!macroend
