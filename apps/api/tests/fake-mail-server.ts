/** An SMTP server that takes everything and keeps it, as `mails`. */
export function fakeMailServer() {
  const mails: string[] = [];
  const server = Bun.listen<{ text: string; isMail: boolean }>({
    hostname: "127.0.0.1",
    port: 0,
    socket: {
      open(socket) {
        socket.data = { text: "", isMail: false };
        socket.write("220 ready\r\n");
      },
      data(socket, chunk) {
        const { data } = socket;
        data.text += chunk.toString();
        if (data.isMail) {
          const end = data.text.indexOf("\r\n.\r\n");
          if (end < 0) return;
          mails.push(data.text.slice(0, end));
          Object.assign(data, { text: "", isMail: false });
          socket.write("250 taken\r\n");
          return;
        }
        while (data.text.includes("\r\n") && !data.isMail) {
          const [line = ""] = data.text.split("\r\n", 1);
          data.text = data.text.slice(line.length + 2);
          data.isMail = line === "DATA";
          socket.write(
            data.isMail
              ? "354 go on\r\n"
              : line === "QUIT"
                ? "221 bye\r\n"
                : "250 ok\r\n"
          );
        }
      },
    },
  });
  return {
    mails,
    port: String(server.port),
    stop: () => server.stop(true),
  };
}
