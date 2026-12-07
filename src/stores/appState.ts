class AppState {
  // Индексная сигнатура разрешает динамические свойства (this[parametr] = value),
  // но требует включать типы всех методов класса в объединение (union)
  [key: string]: unknown;

  public setParameters = (parametr: string, value: unknown): void => {
    this[parametr] = value;
  };

  // Кодирование в Base64
  public e = (data: string): string => {
    return window.btoa(data);
  };

  // Генерация случайного 8-значного ключа
  public r = (): string => {
    let key = "";
    const abc =
      "qwertyuioplkjhgfdsazxcvbnmQWERTYUIOPLKJHGFDSAZXCVBNM0123456789";
    let randomKey = abc[Math.floor(Math.random() * abc.length)];
    while (key.length < 8) {
      key += randomKey;
      randomKey = abc[Math.floor(Math.random() * abc.length)];
    }
    return key;
  };

  // ВАЖНО: .match(/^../) в JS возвращает RegExpMatchArray | null,
  // где result[0] — найденные 2 символа. В TS это нужно явно указать.
  public rk = (data: string): RegExpMatchArray | null => {
    return data.match(/^../);
  };

  // Декодирование из Base64
  public d = (data: string): string => {
    return window.atob(data);
  };
}

export default new AppState();
