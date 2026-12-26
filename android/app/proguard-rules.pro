# AndroidViewModelFactory constructs this class reflectively in the optimized preview.
-keepclassmembers class com.elsewhere.roleplay.ElsewhereViewModel {
    public <init>(android.app.Application);
}
