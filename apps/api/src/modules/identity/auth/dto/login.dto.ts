import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @IsString()
  @IsNotEmpty({ message: "Le nom d'utilisateur est obligatoire." })
  username: string;

  @IsString()
  @IsNotEmpty({ message: 'Le mot de passe est obligatoire.' })
  @MinLength(6, { message: 'Le mot de passe doit comporter au moins 6 caractères.' })
  password: string;
}
