package io.github.zushw.charge;

import static com.tngtech.archunit.library.Architectures.onionArchitecture;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/** Ports and adapters: dependencies point inwards (ADR 1.1.0001). */
@AnalyzeClasses(packages = "io.github.zushw.charge", importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

    @ArchTest
    static final ArchRule DEPENDENCIES_POINT_INWARDS = onionArchitecture()
            .domainModels("..charge.domain..")
            .applicationServices("..charge.application..")
            .adapter("web", "..charge.adapter.web..")
            .adapter("persistence", "..charge.adapter.persistence..")
            .adapter("messaging", "..charge.adapter.messaging..")
            .adapter("provider", "..charge.adapter.provider..")
            // The layers fill up Stage by Stage.
            .withOptionalLayers(true);

    @ArchTest
    static final ArchRule DOMAIN_AND_APPLICATION_IGNORE_THE_FRAMEWORKS = noClasses()
            .that().resideInAnyPackage("..charge.domain..", "..charge.application..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "org.springframework..", "jakarta.persistence..", "org.apache.kafka..")
            .allowEmptyShould(true);
}
