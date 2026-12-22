output "instance_id" {
  value = aws_instance.machine.id
}

output "repositories" {
  description = "Where to push the two images."
  value = {
    charge-service = aws_ecr_repository.service.repository_url
    fake-provider  = aws_ecr_repository.provider.repository_url
  }
}

output "tunnel" {
  description = "Puts the API on localhost:8080 of the computer that runs it."
  value       = "aws ssm start-session --region ${var.region} --target ${aws_instance.machine.id} --document-name AWS-StartPortForwardingSession --parameters portNumber=8080,localPortNumber=8080"
}
