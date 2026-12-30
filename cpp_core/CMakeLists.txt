cmake_minimum_required(VERSION 3.16)
project(rsaas_railtech VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# Static safety wrapper library (single source of truth, zero external deps)
add_library(rsaas_safety STATIC
    src/safety_wrapper.cpp
)
target_include_directories(rsaas_safety PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)
if(MSVC)
    target_compile_options(rsaas_safety PRIVATE /W4 /WX)
else()
    target_compile_options(rsaas_safety PRIVATE -Wall -Wextra -Wpedantic -Werror)
endif()

# JSON/CSV lines CLI runner for Node/Python bridge
add_executable(rsaas_cli
    src/cli_runner.cpp
)
target_link_libraries(rsaas_cli PRIVATE rsaas_safety)
if(MSVC)
    target_compile_options(rsaas_cli PRIVATE /W4)
else()
    target_compile_options(rsaas_cli PRIVATE -Wall -Wextra -Wpedantic)
endif()

# Deterministic safety invariant unit tests
add_executable(test_invariants
    tests/test_invariants.cpp
)
target_link_libraries(test_invariants PRIVATE rsaas_safety)
if(MSVC)
    target_compile_options(test_invariants PRIVATE /W4)
else()
    target_compile_options(test_invariants PRIVATE -Wall -Wextra -Wpedantic)
endif()

enable_testing()
add_test(NAME safety_invariants COMMAND test_invariants)
