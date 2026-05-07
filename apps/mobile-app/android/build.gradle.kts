allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    project.evaluationDependsOn(":app")

    plugins.withType<com.android.build.gradle.BasePlugin> {
        val android = project.extensions.getByType(com.android.build.gradle.BaseExtension::class.java)
        android.compileOptions {
            isCoreLibraryDesugaringEnabled = true
        }
        android.defaultConfig.multiDexEnabled = true
        project.dependencies.add(
            "coreLibraryDesugaring",
            "com.android.tools:desugar_jdk_libs:2.1.4"
        )
    }
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
