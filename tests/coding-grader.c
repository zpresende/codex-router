// One case per process. A fresh JavaScriptCore global has no host callbacks,
// file APIs, module loader or network access. Only the input reaches the function.
#include <JavaScriptCore/JavaScript.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

int main(int argc, char **argv) {
    alarm(2);
    char fixture[16384], body[32769];
    if (argc != 2 || !fgets(fixture, sizeof fixture, stdin)) return 2;
    size_t size = fread(body, 1, sizeof body, stdin);
    if (size == sizeof body || ferror(stdin)) return 2;
    body[size] = 0;
    JSGlobalContextRef ctx = JSGlobalContextCreate(NULL);
    JSStringRef param = JSStringCreateWithUTF8CString("input");
    JSStringRef source = JSStringCreateWithUTF8CString(body);
    JSStringRef json = JSStringCreateWithUTF8CString(fixture);
    JSValueRef arg = JSValueMakeFromJSONString(ctx, json);
    if (!arg) return 2;
    JSValueProtect(ctx, arg);
    // Compile trusted checks and candidate separately so the latter cannot
    // see the answer key or the checker's lexical scope.
    JSStringRef checks = JSStringCreateWithUTF8CString(argv[1]);
    JSValueRef check = JSEvaluateScript(ctx, checks, NULL, NULL, 1, NULL);
    if (!check || !JSValueIsObject(ctx, check)) return 2;
    JSObjectRef verify = JSValueToObject(ctx, check, NULL);
    if (!JSObjectIsFunction(ctx, verify)) return 2;
    JSValueProtect(ctx, verify);
    JSObjectRef fn = JSObjectMakeFunction(ctx, NULL, 1, &param, source, NULL, 1, NULL);
    if (!fn) return 1;
    JSValueRef args[] = {fn, arg};
    JSValueRef result = JSObjectCallAsFunction(ctx, verify, NULL, 2, args, NULL);
    return result && JSValueIsBoolean(ctx, result) && JSValueToBoolean(ctx, result) ? 0 : 1;
}
