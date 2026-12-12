' Puts a desktop icon on Windows for Ultimate Upgrade Path Planner.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("Wscript.Shell")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
desktop = sh.SpecialFolders("Desktop")
Set sc = sh.CreateShortcut(desktop & "\Ultimate Upgrade Path Planner.lnk")
sc.TargetPath = "wscript.exe"
sc.Arguments = """" & folder & "\Open Class Tree.vbs" & """"
sc.WorkingDirectory = folder
sc.WindowStyle = 1
sc.IconLocation = folder & "\class-tree.ico"
sc.Description = "Ultimate Upgrade Path Planner"
sc.Save
MsgBox "Desktop shortcut created: Ultimate Upgrade Path Planner", 64, "Ultimate Upgrade Path Planner"