' Double-click this file. No command window.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("Wscript.Shell")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
html = folder & "\index.html"
sh.Run """" & html & """", 1, False
