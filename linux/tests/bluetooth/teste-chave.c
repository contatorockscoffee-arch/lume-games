/* A função do kernel que recebe a resposta da placa, com conexões inventadas. FUNCAO é o arquivo tirado do patch.
 * Mostra, por caso, qual conexão foi liberada e o tamanho da chave das conexões 1 e 2. */
#include <stdint.h>
#include <stdio.h>
typedef uint8_t u8; typedef uint16_t u16;
struct hci_dev { int lock; };
struct sk_buff;
struct hci_conn { u16 handle; u8 enc_key_size; };
struct hci_cp_read_enc_key_size { u16 handle; } __attribute__((packed));
struct hci_rp_read_enc_key_size { u8 status; u16 handle; u8 key_size; } __attribute__((packed));
#define HCI_OP_READ_ENC_KEY_SIZE 0x1408
#define le16_to_cpu(x) (x)
#define bt_dev_dbg(...)  ((void)0)
#define bt_dev_err(...)  ((void)0)
#define bt_dev_warn(...) ((void)0)
#define hci_dev_lock(d)   ((d)->lock++)
#define hci_dev_unlock(d) ((d)->lock--)
static struct hci_conn C[2];
static struct hci_cp_read_enc_key_size pedido;
static int tem_pedido, liberada;
static struct hci_conn* hci_conn_hash_lookup_handle(struct hci_dev* d, u16 h) {
    (void)d;
    for (int i = 0; i < 2; i++) if (C[i].handle == h) return &C[i];
    return 0;
}
__attribute__((unused)) static void* hci_sent_cmd_data(struct hci_dev* d, u16 op) {
    (void)d;
    return tem_pedido && op == HCI_OP_READ_ENC_KEY_SIZE ? &pedido : 0;
}
static void hci_encrypt_cfm(struct hci_conn* c, u8 status) { (void)status; liberada = c->handle; }
#include FUNCAO

static void caso(int perguntou, int status, int respondeu) {
    struct hci_dev d = { 0 };
    struct hci_rp_read_enc_key_size rp = { (u8)status, (u16)respondeu, 16 };
    C[0] = (struct hci_conn){ 1, 0 }; C[1] = (struct hci_conn){ 2, 0 };
    tem_pedido = perguntou != 0; pedido.handle = (u16)perguntou; liberada = 0;
    hci_cc_read_enc_key_size(&d, &rp, 0);
    printf("%d:%d,%d%s ", liberada, C[0].enc_key_size, C[1].enc_key_size, d.lock ? "!" : "");
}
int main(void) {
    caso(1, 0, 1);   /* um controle só */
    caso(2, 0, 2);   /* placa boa, dois controles */
    caso(2, 0, 1);   /* RTL8822BE: perguntou da 2, respondeu 1 */
    caso(2, 5, 1);   /* a mesma, com erro: a chave da 2 fica 0 (conexão recusada) */
    caso(0, 0, 1);   /* sem pedido guardado: vale a resposta */
    caso(2, 0, 9);   /* número que não existe */
    return 0;
}
