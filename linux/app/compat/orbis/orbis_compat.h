// Lume no Linux: as funções do sistema do PS4 (OpenOrbis) que o código de ps4/SDL2 usa, com o mesmo
// nome e a mesma assinatura, implementadas em ../orbis_linux.cpp. Assim o app do PS4 compila no Linux
// sem mudanças (só a tela tem #ifdef LUME_LINUX, porque lá a resolução não é fixa em 1080p).
//
// Só entra aqui o que o Lume usa de fato. Os valores das constantes valem dentro do Linux; os do PS4 não
// importam porque nada disto sai do processo (exceção: botoes.txt guarda bits de botão, e o arquivo do
// Linux é só do Linux).
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#include <wchar.h>
#include <pthread.h>

#ifdef __cplusplus
extern "C" {
#endif

// ---------------------------------------------------------------- kernel
typedef struct OrbisKernelTimeval { int64_t tv_sec; int64_t tv_usec; } OrbisKernelTimeval;
typedef int32_t OrbisKernelModule;
typedef struct OrbisKernelModuleInfo { size_t size; char name[256]; } OrbisKernelModuleInfo;
#define ORBIS_KERNEL_PRIO_FIFO_LOWEST 767

int      sceKernelMkdir(const char* path, int mode);
int      sceKernelUsleep(unsigned int us);
int      sceKernelGettimeofday(OrbisKernelTimeval* tv);
uint64_t sceKernelGetProcessTime(void);
// Cores dos emuladores: no PS4 são .prx; no Linux o mesmo caminho aponta para uma biblioteca .so.
int      sceKernelLoadStartModule(const char* path, size_t argc, const void* argv, uint32_t flags, void* opt, int* res);
int      sceKernelStopUnloadModule(int handle, size_t argc, const void* argv, uint32_t flags, void* opt, int* res);
int      sceKernelDlsym(int handle, const char* symbol, void** addr);
int      sceKernelGetModuleList(OrbisKernelModule* list, size_t max, size_t* count);
int      sceKernelGetModuleInfo(OrbisKernelModule mod, OrbisKernelModuleInfo* info);
int      sceKernelGetCpuTemperature(int* temp);
int      sceKernelGetSocSensorTemperature(int sensor, int* temp);
pthread_t scePthreadSelf(void);
int      scePthreadGetprio(pthread_t t, int* prio);
int      scePthreadSetprio(pthread_t t, int prio);

// ---------------------------------------------------------------- módulos do sistema (no Linux não há)
#define ORBIS_SYSMODULE_INTERNAL_NET            1
#define ORBIS_SYSMODULE_INTERNAL_HTTP           2
#define ORBIS_SYSMODULE_INTERNAL_SSL            3
#define ORBIS_SYSMODULE_INTERNAL_APP_INST_UTIL  4
#define ORBIS_SYSMODULE_INTERNAL_BGFT           5
#define ORBIS_SYSMODULE_INTERNAL_COMMON_DIALOG  6
#define ORBIS_SYSMODULE_IME_DIALOG              7
int sceSysmoduleLoadModuleInternal(uint32_t id);
int sceSysmoduleLoadModule(uint16_t id);

// ---------------------------------------------------------------- rede
typedef struct OrbisNetInAddr { uint32_t s_addr; } OrbisNetInAddr;
int sceNetInit(void);
int sceNetPoolCreate(const char* name, int size, int flags);
int sceNetResolverCreate(const char* name, int memId, int flags);
int sceNetResolverStartNtoa(int rid, const char* host, OrbisNetInAddr* addr, int timeout, int retry, int flags);
int sceNetResolverDestroy(int rid);
int sceSslInit(size_t poolSize);

// ---------------------------------------------------------------- HTTP (no Linux: libcurl)
#define SSL_POOLSIZE                (256 * 1024)   // no PS4 vêm dos cabeçalhos do OpenOrbis; aqui não são usados
#define LIBHTTP_POOLSIZE            (256 * 1024)
#define ORBIS_HTTP_VERSION_1_1      1
#define ORBIS_METHOD_GET            0
#define ORBIS_HTTP_CONTENTLEN_EXIST 0
typedef int (*OrbisHttpsCallback)(int, unsigned int, void* const[], int, void*);
int sceHttpInit(int netMemId, int sslCtxId, size_t poolSize);
int sceHttpCreateTemplate(int ctx, const char* userAgent, int httpVer, int autoProxy);
int sceHttpsSetSslCallback(int tpl, OrbisHttpsCallback cb, void* user);
int sceHttpSetConnectTimeOut(int id, uint32_t usec);
int sceHttpSetResolveTimeOut(int id, uint32_t usec);
int sceHttpSetAutoRedirect(int id, int enable);
int sceHttpCreateConnectionWithURL(int tpl, const char* url, bool keepAlive);
int sceHttpCreateRequestWithURL(int conn, int method, const char* url, uint64_t contentLength);
int sceHttpAddRequestHeader(int req, const char* name, const char* value, uint32_t mode);
int sceHttpSendRequest(int req, const void* data, size_t size);
int sceHttpGetStatusCode(int req, int32_t* status);
int sceHttpGetResponseContentLength(int req, int32_t* type, size_t* length);
int sceHttpGetAllResponseHeaders(int req, char** header, size_t* size);
int sceHttpReadData(int req, void* data, uint32_t size);
int sceHttpAbortRequest(int req);
int sceHttpDeleteRequest(int req);
int sceHttpDeleteConnection(int conn);
int sceHttpDeleteTemplate(int tpl);

// ---------------------------------------------------------------- controle (no Linux: SDL GameController + teclado)
#define ORBIS_PAD_BUTTON_L3        0x00000002
#define ORBIS_PAD_BUTTON_R3        0x00000004
#define ORBIS_PAD_BUTTON_OPTIONS   0x00000008
#define ORBIS_PAD_BUTTON_UP        0x00000010
#define ORBIS_PAD_BUTTON_RIGHT     0x00000020
#define ORBIS_PAD_BUTTON_DOWN      0x00000040
#define ORBIS_PAD_BUTTON_LEFT      0x00000080
#define ORBIS_PAD_BUTTON_L2        0x00000100
#define ORBIS_PAD_BUTTON_R2        0x00000200
#define ORBIS_PAD_BUTTON_L1        0x00000400
#define ORBIS_PAD_BUTTON_R1        0x00000800
#define ORBIS_PAD_BUTTON_TRIANGLE  0x00001000
#define ORBIS_PAD_BUTTON_CIRCLE    0x00002000
#define ORBIS_PAD_BUTTON_CROSS     0x00004000
#define ORBIS_PAD_BUTTON_SQUARE    0x00008000
#define ORBIS_PAD_BUTTON_TOUCH_PAD 0x00100000
typedef struct OrbisPadStick { uint8_t x, y; } OrbisPadStick;
typedef struct OrbisPadAnalogButtons { uint8_t l2, r2; } OrbisPadAnalogButtons;
typedef struct OrbisPadData {
    uint32_t buttons;
    OrbisPadStick leftStick, rightStick;
    OrbisPadAnalogButtons analogButtons;
    bool connected;
} OrbisPadData;
int scePadInit(void);
int scePadOpen(int userId, int type, int index, const void* param);
int scePadReadState(int handle, OrbisPadData* data);

// ---------------------------------------------------------------- usuários (no Linux: um por controle)
#define ORBIS_USER_SERVICE_MAX_LOGIN_USERS 8   // no PS4 são 4; aqui, um por controle
#define ORBIS_USER_SERVICE_USER_ID_INVALID (-1)
#define ORBIS_USER_SERVICE_USER_ID_SYSTEM  0xFF
typedef struct OrbisUserServiceInitializeParams { int32_t priority; } OrbisUserServiceInitializeParams;
typedef struct OrbisUserServiceLoginUserIdList { int32_t userId[ORBIS_USER_SERVICE_MAX_LOGIN_USERS]; } OrbisUserServiceLoginUserIdList;
int sceUserServiceInitialize(OrbisUserServiceInitializeParams* p);
int sceUserServiceGetInitialUser(int32_t* user);
int sceUserServiceGetLoginUserIdList(OrbisUserServiceLoginUserIdList* list);

// ---------------------------------------------------------------- som (no Linux: ALSA, saída "default" = lume-audio)
#define ORBIS_AUDIO_OUT_PORT_TYPE_MAIN          0
#define ORBIS_AUDIO_OUT_PARAM_FORMAT_S16_STEREO 1
int sceAudioOutInit(void);
int sceAudioOutOpen(int userId, int type, int index, uint32_t len, uint32_t freq, uint32_t param);
int sceAudioOutOutput(int handle, const void* buf);
int sceAudioOutClose(int handle);

// ---------------------------------------------------------------- instalação de PKG (só existe no PS4)
typedef int32_t OrbisBgftTaskId;
typedef struct OrbisBgftInitParams { void* heap; size_t heapSize; } OrbisBgftInitParams;
typedef struct OrbisBgftDownloadParam {
    int userId; int entitlementType;
    const char* id; const char* contentUrl; const char* contentExUrl; const char* contentName;
    const char* iconPath; const char* skuId; int option; const char* playgoScenarioId; const char* releaseDate;
    const char* packageType; const char* packageSubType; uint64_t packageSize;
} OrbisBgftDownloadParam;
typedef struct OrbisBgftDownloadParamEx { OrbisBgftDownloadParam params; uint32_t slot; } OrbisBgftDownloadParamEx;
typedef struct OrbisBgftTaskProgress { uint64_t length; uint64_t transferred; int32_t errorResult; } OrbisBgftTaskProgress;
#define ORBIS_BGFT_TASK_OPT_DISABLE_CDN_QUERY_PARAM 0x10000
int sceBgftServiceIntInit(OrbisBgftInitParams* p);
int sceBgftServiceIntDownloadRegisterTaskByStorageEx(OrbisBgftDownloadParamEx* p, OrbisBgftTaskId* task);
int sceBgftServiceDownloadStartTask(OrbisBgftTaskId task);
int sceBgftServiceDownloadGetProgress(OrbisBgftTaskId task, OrbisBgftTaskProgress* p);
int sceAppInstUtilInitialize(void);
int sceAppInstUtilGetInstallProgress(const char* contentId, uint32_t* pct);
int sceAppInstUtilAppIsInInstalling(const char* contentId);
int sceAppInstUtilAppExists(const char* titleId, int32_t* exists);

typedef enum { LaunchApp_None = 0 } LaunchAppCheckFlag;
typedef struct LncAppParam { uint32_t size; uint32_t user_id; uint32_t app_opt; uint64_t crash_report; LaunchAppCheckFlag LaunchAppCheck_flag; } LncAppParam;
int sceLncUtilLaunchApp(const char* titleId, const char* const* argv, LncAppParam* p);

// ---------------------------------------------------------------- teclado do sistema (no Linux não há: o Lume avisa)
#define ORBIS_TYPE_DEFAULT        0
#define ORBIS_TYPE_TYPE_URL       1
#define ORBIS_BUTTON_LABEL_SEARCH 1
#define ORBIS_BUTTON_LABEL_GO     2
#define ORBIS_H_CENTER            1
#define ORBIS_V_CENTER            1
#define ORBIS_DIALOG_OK           0
#define ORBIS_DIALOG_CANCEL       1
typedef struct OrbisImeDialogSetting {
    uint32_t userId; int type; int enterLabel; uint32_t maxTextLength; wchar_t* inputTextBuffer;
    float posx, posy; int horizontalAlignment, verticalAlignment; const wchar_t* title; const wchar_t* placeholder;
} OrbisImeDialogSetting;
typedef struct OrbisDialogResult { int endstatus; } OrbisDialogResult;
int sceCommonDialogInitialize(void);
int sceImeDialogInit(const OrbisImeDialogSetting* p, void* extended);
int sceImeDialogGetStatus(void);
int sceImeDialogGetResult(OrbisDialogResult* r);
int sceImeDialogTerm(void);

#ifdef __cplusplus
}
#endif
