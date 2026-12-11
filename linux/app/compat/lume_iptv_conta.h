// Bartop: listas da TV ao vivo guardadas na conta Lume (cadastradas pelo Lume do PC ou pela página /tv do servidor).
// O Bartop só lê: GET /tv/listas com o token do aparelho (lume_cloud_api) devolve {"listas":[{"id","nome","url","criada"}]}.
// 401 = aparelho sem conta (ou desvinculado): as listas da conta saem e ficam só as locais. Sem internet: a última cópia
// (conta.txt na pasta da TV). Nada aqui escreve endereço de lista no registro.
#pragma once
#include <string>
#include <vector>

struct LumeContaLista { std::string id, nome, url; };

// Lê a resposta do servidor. 1 = entendeu (a lista pode vir vazia); 0 = não é a resposta esperada.
int lume_iptv_conta_ler(const char* json, size_t n, std::vector<LumeContaLista>& out);

// Cópia guardada (uma lista por linha: id, nome e endereço separados por tabulação)
std::string lume_iptv_conta_texto(const std::vector<LumeContaLista>& v);
void lume_iptv_conta_do_texto(const std::string& t, std::vector<LumeContaLista>& out);

// Pede ao servidor. api: lume_cloud_api (os testes passam outra). Devolve o que vale agora em out e:
//   1 = veio do servidor (cópia gravada), 0 = sem resposta boa (out = última cópia), -1 = sem conta (out vazio, cópia apagada)
typedef int (*LumeIptvContaApi)(const char* method, const char* pathQ, const char* json, char** resp, int* respLen, char* why, int wl);
int lume_iptv_conta_buscar(LumeIptvContaApi api, const std::string& arquivoCopia, std::vector<LumeContaLista>& out);

// Uma fonte de canais: as locais (listas.txt) primeiro, depois as da conta. Lista da conta com o mesmo endereço de uma
// local não entra de novo; id repetido também não.
struct LumeIptvFonte { std::string endereco, nome, contaId; };
std::vector<LumeIptvFonte> lume_iptv_conta_juntar(const std::vector<std::string>& locais, const std::vector<LumeContaLista>& conta);
